import {
  app,
  ipcMain,
  type BrowserWindow,
  type MenuItemConstructorOptions,
} from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  AppImageUpdater,
  DebUpdater,
  MacUpdater,
  NsisUpdater,
} from 'electron-updater';
import { appOrigin } from '../../page/src/library/platform.ts';
import { desktopUpdates, updateTarget } from './updates.ts';

export function setupUpdates(
  window: () => BrowserWindow | undefined,
  show: () => void
) {
  // Development and ad-hoc Mac packages omit this resource.
  if (
    !app.isPackaged ||
    !existsSync(join(process.resourcesPath, 'app-update.yml'))
  )
    return;
  const target = updateTarget(
    process.platform,
    process.arch,
    !!process.env.APPIMAGE,
    existsSync(join(process.resourcesPath, 'package-type'))
  );
  if (!target) return;

  const updater =
    target === 'macos'
      ? new MacUpdater()
      : target === 'windows'
        ? new NsisUpdater()
        : target.endsWith('-deb')
          ? new DebUpdater()
          : new AppImageUpdater();
  updater.logger = null;
  // We do not use staged rollouts. Omit the per-install identifier from
  // checks and redirects, and reject any non-HTTPS download.
  updater.requestHeaders = { 'x-user-staging-id': '' };
  updater.netSession.webRequest.onBeforeRequest((request, done) => {
    done({ cancel: new URL(request.url).protocol !== 'https:' });
  });

  const updates = desktopUpdates(updater, app.getVersion(), target, (state) => {
    if (state.phase === 'error' && state.action === 'install' && !window())
      show();
    window()?.webContents.send('update-state', state);
  });
  let pendingSettings = false;
  ipcMain.on('desktop-update', (event, action: unknown) => {
    const win = window();
    if (
      !win ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame
    )
      return;
    const url = event.senderFrame.url;
    if (url !== appOrigin + '/' && url !== appOrigin + '/?safe=1') return;
    switch (action) {
      case 'listen':
        event.reply('update-state', updates.state);
        if (pendingSettings) {
          pendingSettings = false;
          event.reply('open-updates');
        }
        break;
      case 'check':
        void updates.check();
        break;
      case 'download':
        void updates.download();
        break;
      case 'install':
        updates.restart(() =>
          win.webContents.close({ waitForBeforeUnload: true })
        );
        break;
    }
  });

  const check = () => void updates.check(true);
  setTimeout(check, 15_000).unref();
  setInterval(check, 4 * 60 * 60 * 1000).unref();

  const menu: MenuItemConstructorOptions = {
    id: 'check-for-updates',
    label: 'Check for Updates…',
    click() {
      pendingSettings =
        !window() || !!window()?.webContents.isLoadingMainFrame();
      show();
      if (!pendingSettings) window()?.webContents.send('open-updates');
      void updates.check();
    },
  };
  return { updates, menu };
}

import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  MenuItem,
  protocol,
  safeStorage,
  session,
  shell,
} from 'electron';
import { enableFileCommands, fileMenu, nativeContextMenu } from './menu.ts';
import { join } from 'node:path';
import {
  appId,
  appOrigin,
  appScheme,
} from '../../page/src/library/platform.ts';
import { createHost, externalLink } from './host.ts';
import { credentialProfile } from './secureStorage.ts';
import { registerAppImageSetup } from './appImage.ts';
import { setupUpdates } from './updateMenu.ts';

// Automated runs use a disposable profile and render without activating a
// native window. Set the macOS policy before the app becomes ready.
const background = process.env.GT_PAGE_AUTOMATION === '1';
if (background && process.platform === 'darwin')
  app.setActivationPolicy('accessory');

const title = 'GT Page';
app.setName(title);
// Match the installer's Start menu shortcut so windows share its taskbar icon.
if (process.platform === 'win32' && app.isPackaged)
  app.setAppUserModelId(appId);
const credentials = credentialProfile(
  process.platform,
  app.isPackaged ? app.getAppPath() : undefined,
  process.versions.electron
);
app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  {
    scheme: appScheme,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      codeCache: true,
    },
  },
]);

const editor = appOrigin + '/';
const safe = editor + '?safe=1';
let window: BrowserWindow | undefined;
let updater: ReturnType<typeof setupUpdates>;

// macOS ignores a window's focus request while another app is active.
function returnToEditor() {
  showEditor();
  if (!background) app.focus({ steal: true });
}

function showEditor() {
  if (updater?.updates.state.phase === 'installing') return;
  if (window) {
    if (background) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    return;
  }
  const image =
    !background && app.isPackaged && process.platform === 'linux'
      ? process.env.APPIMAGE
      : undefined;
  const win = new BrowserWindow({
    title,
    width: 1380,
    height: 900,
    minWidth: 420,
    minHeight: 360,
    show: false,
    focusable: !background,
    skipTaskbar: background,
    icon: join(__dirname, 'icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      additionalArguments: image ? ['--gt-page-appimage'] : [],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      backgroundThrottling: !background,
      // macOS supplies an offline dictionary. Other platforms would fetch
      // one from the Chromium CDN on first use.
      spellcheck: process.platform === 'darwin',
    },
  });
  window = win;
  nativeContextMenu(win);
  const contents = win.webContents;
  if (image) {
    registerAppImageSetup(contents, {
      image,
      icon: join(__dirname, 'icon.png'),
      profile: app.getPath('userData'),
      home: app.getPath('home'),
      dataHome: process.env.XDG_DATA_HOME,
    });
  }
  const host = createHost(
    join(__dirname, 'renderer'),
    (url) => shell.openExternal(url),
    {
      directory: join(app.getPath('userData'), credentials.folder ?? ''),
      safeStorage,
      keychainIdentity: credentials.keychainIdentity,
    },
    returnToEditor
  );
  protocol.handle(appScheme, host.handle);
  // Do not depend on a final renderer fetch surviving reload or a crash.
  contents.on('did-navigate', host.disconnect);
  contents.on('render-process-gone', host.disconnect);
  win.on('closed', () => {
    enableFileCommands(false);
    protocol.unhandle(appScheme);
    host.close();
    window = undefined;
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (externalLink(url)) void shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  contents.on('will-frame-navigate', (event) => {
    if (
      event.isMainFrame
        ? event.url !== editor && event.url !== safe
        : event.url !== editor + 'preview.html'
    )
      event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.on('will-prevent-unload', (event) => {
    if (background) return app.exit(1);
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'Leave GT Page with unsaved changes?',
      detail:
        'Return to your document to finish saving. Leaving now may discard your latest edits.',
      buttons: ['Keep editing', 'Leave'],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 1) event.preventDefault();
    else updater?.updates.keepEditing();
  });
  win.once('ready-to-show', () => {
    enableFileCommands(true);
    if (background) return;
    win.show();
  });
  void win
    .loadURL(process.argv.includes('--safe') ? safe : editor)
    .catch(() => {
      if (!win.isDestroyed()) {
        if (background) return app.exit(1);
        dialog.showErrorBox(
          'GT Page',
          'The editor couldn’t start. Reinstall GT Page and open it again.'
        );
        win.close();
      }
    });
}

function start() {
  const permissions = session.defaultSession;
  permissions.webRequest.onBeforeRequest(
    { urls: [appOrigin + '/*'] },
    (request, done) => {
      const trusted =
        !!request.frame &&
        request.frame === window?.webContents.mainFrame &&
        request.initiatorOrigin === appOrigin;
      done({ cancel: request.method === 'POST' && !trusted });
    }
  );
  const clipboard = (permission: string) =>
    permission === 'clipboard-sanitized-write' ||
    permission === 'clipboard-read';
  permissions.setPermissionCheckHandler(
    (_contents, permission, origin) =>
      clipboard(permission) && origin === appOrigin
  );
  permissions.setPermissionRequestHandler(
    (_contents, permission, grant, details) => {
      grant(
        clipboard(permission) &&
          details.isMainFrame &&
          details.requestingUrl.startsWith(editor)
      );
    }
  );

  const mac = process.platform === 'darwin';
  if (!background) updater = setupUpdates(() => window, showEditor);
  const menu = Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    fileMenu(() => window, showEditor),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        {
          label: 'Reload in Safe Mode',
          click: () => void window?.loadURL(safe),
        },
        {
          label: 'Reload with Customizations',
          click: () => void window?.loadURL(editor),
        },
      ],
    },
    { role: 'windowMenu' },
    ...(!mac && updater
      ? [{ role: 'help' as const, submenu: [updater.menu] }]
      : []),
  ]);
  if (mac && updater)
    menu.items[0]?.submenu?.insert(1, new MenuItem(updater.menu));
  Menu.setApplicationMenu(menu);
  showEditor();
  app.on('activate', showEditor);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (credentials.appName) {
    // Keep the locked Library (including --user-data-dir) when selecting
    // the development Keychain item before Electron becomes ready.
    app.setPath('userData', app.getPath('userData'));
    app.setName(credentials.appName);
  }
  app.on('second-instance', () => {
    if (app.isReady()) showEditor();
  });
  app.on('window-all-closed', () => {
    if (updater?.updates.installAfterClose()) return;
    if (process.platform !== 'darwin') app.quit();
  });
  void app.whenReady().then(start);
}

import { contextBridge, ipcRenderer } from 'electron';
import type { AppImageSetup } from '../../page/src/workspace/appImageSetup.ts';
import type { FileCommand } from '../../page/src/workspace/fileMenu.ts';
import type { UpdateState } from '../../page/src/workspace/desktopUpdates.ts';

// One-way only. The renderer can subscribe to a menu selection, never ask
// to read a path or access Electron's IPC/event objects.
contextBridge.exposeInMainWorld('gtPageMenu', {
  listen(callback: (command: FileCommand) => void) {
    const receive = (_event: unknown, command: FileCommand) =>
      callback(command);
    ipcRenderer.on('file-command', receive);
    return () => {
      ipcRenderer.off('file-command', receive);
    };
  },
});

if (process.isMainFrame) {
  if (process.argv.includes('--gt-page-appimage')) {
    const setup: AppImageSetup = {
      offer: () => ipcRenderer.invoke('appimage-setup', 'offer'),
      add: () => ipcRenderer.invoke('appimage-setup', 'add'),
      skip: () => {
        void ipcRenderer.invoke('appimage-setup', 'skip').catch(() => {});
      },
    };
    contextBridge.exposeInMainWorld('gtPageAppImage', setup);
  }

  const updates: NonNullable<Window['gtPageUpdates']> = {
    listen(callback) {
      const receive = (_event: unknown, state: UpdateState) => callback(state);
      ipcRenderer.on('update-state', receive);
      ipcRenderer.send('desktop-update', 'listen');
      return () => {
        ipcRenderer.off('update-state', receive);
      };
    },
    onOpen(callback) {
      const open = () => callback();
      ipcRenderer.on('open-updates', open);
      return () => {
        ipcRenderer.off('open-updates', open);
      };
    },
    check: () => ipcRenderer.send('desktop-update', 'check'),
    download: () => ipcRenderer.send('desktop-update', 'download'),
    install: () => ipcRenderer.send('desktop-update', 'install'),
  };
  contextBridge.exposeInMainWorld('gtPageUpdates', updates);
}

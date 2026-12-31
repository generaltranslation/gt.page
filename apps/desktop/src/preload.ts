import { contextBridge, ipcRenderer } from 'electron';
import type { FileCommand } from '../../page/src/workspace/fileMenu.ts';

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

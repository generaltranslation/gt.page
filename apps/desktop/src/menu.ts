import {
  dialog,
  Menu,
  type BrowserWindow,
  type MenuItemConstructorOptions,
} from 'electron';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { FileCommand } from '../../page/src/workspace/fileMenu.ts';

export function fileMenu(
  current: () => BrowserWindow | undefined,
  show: () => void
): MenuItemConstructorOptions {
  async function send(type: FileCommand['type']) {
    const win = current();
    if (!win) return;
    let command: FileCommand = { type: 'new' };
    if (type === 'import') {
      try {
        const {
          filePaths: [path],
        } = await dialog.showOpenDialog(win, {
          title: 'Import Document',
          properties: ['openFile'],
          filters: [
            {
              name: 'Documents',
              extensions: ['md', 'markdown', 'mdx', 'txt', 'json'],
            },
          ],
        });
        if (!path) return;
        command = {
          type,
          name: basename(path),
          text: await readFile(path, 'utf8'),
        };
      } catch {
        dialog.showErrorBox(
          'GT Page',
          'The file couldn’t be read. Check that you have permission and try again.'
        );
        return;
      }
    }
    if (!win.isDestroyed()) win.webContents.send('file-command', command);
  }
  return {
    label: 'File',
    submenu: [
      { label: 'Open GT Page', click: show },
      {
        id: 'new',
        enabled: false,
        label: 'New Document',
        accelerator: 'CmdOrCtrl+N',
        click: () => void send('new'),
      },
      {
        id: 'import',
        enabled: false,
        label: 'Import Document…',
        accelerator: 'CmdOrCtrl+O',
        click: () => void send('import'),
      },
      { type: 'separator' },
      { role: process.platform === 'darwin' ? 'close' : 'quit' },
    ],
  };
}

// On macOS the File menu outlives its last window.
export function enableFileCommands(enabled: boolean) {
  const menu = Menu.getApplicationMenu();
  for (const id of ['new', 'import']) {
    const item = menu?.getMenuItemById(id);
    if (item) item.enabled = enabled;
  }
}

// The web editor handles ordinary right clicks. Shift-right-click requests
// the native menu, including the OS's spelling corrections.
export function nativeContextMenu(win: BrowserWindow) {
  win.webContents.on('context-menu', (_event, params) => {
    if (!params.isEditable) return;
    const corrections = params.dictionarySuggestions.map((word) => ({
      label: word,
      click: () => win.webContents.replaceMisspelling(word),
    }));
    Menu.buildFromTemplate([
      ...corrections,
      ...(corrections.length ? [{ type: 'separator' as const }] : []),
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectAll' },
    ]).popup({ window: win });
  });
}

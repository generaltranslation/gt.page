import electron from 'electron';
import { developmentMacApp } from './localMac.ts';

if (process.platform === 'darwin') {
  const { packageIcon } = await import('./icon.mjs');
  const executable = await developmentMacApp('dist', electron, packageIcon);
  process.execve(executable, [executable, ...process.argv.slice(2)]);
} else {
  await import('electron/cli.js');
}

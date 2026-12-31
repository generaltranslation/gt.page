import { downloadFiles, type Download } from './downloads.ts';

// Finder installs the disk image. Squirrel.Mac needs a ZIP of the same app.
export const macUpdateZip = 'GT-Page-macOS-universal.zip';
export function updateFile(target: Download) {
  return target === 'macos' ? macUpdateZip : downloadFiles[target];
}

// electron-updater's generic provider requests one index per OS and CPU.
// Both Linux formats for a given architecture share an index.
export const updateIndexes = {
  macos: 'latest-mac.yml',
  windows: 'latest.yml',
  'linux-x64': 'latest-linux.yml',
  'linux-arm64': 'latest-linux-arm64.yml',
  'linux-x64-deb': 'latest-linux.yml',
  'linux-arm64-deb': 'latest-linux-arm64.yml',
} as const satisfies Record<Download, string>;

export const updateTargets = Object.keys(updateIndexes) as Download[];

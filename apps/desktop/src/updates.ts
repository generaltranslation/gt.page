import type { AppUpdater, UpdateInfo } from 'electron-updater';
import type { Download } from '../../page/src/library/downloads.ts';
import {
  updateFile,
  updateIndexes,
  updateTargets,
} from '../../page/src/library/updateFiles.ts';
import type { UpdateState } from '../../page/src/workspace/desktopUpdates.ts';

export function updateTarget(
  platform: NodeJS.Platform,
  arch: NodeJS.Architecture,
  appImage: boolean,
  deb: boolean
): Download | undefined {
  if (platform === 'darwin') return 'macos';
  if (platform === 'win32' && arch === 'x64') return 'windows';
  if (platform !== 'linux' || (arch !== 'arm64' && arch !== 'x64')) return;
  // Builder stages both formats from one directory, so an AppImage can
  // also contain the Debian package marker.
  if (appImage) return `linux-${arch}`;
  if (deb) return `linux-${arch}-deb`;
}

// Accept only the expected relative names and SHA-512 digests from our
// packaging pipeline. Never let a feed redirect the updater to another URL.
function validRelease(info: UpdateInfo, target: Download) {
  const names: string[] = updateTargets
    .filter((key) => updateIndexes[key] === updateIndexes[target])
    .map(updateFile);
  return (
    typeof info.version === 'string' &&
    /^\d+\.\d+\.\d+$/.test(info.version) &&
    !('packages' in info) &&
    Array.isArray(info.files) &&
    info.files.some((file) => file.url === updateFile(target)) &&
    info.files.every(
      (file) =>
        names.includes(file.url) &&
        typeof file.sha512 === 'string' &&
        /^[A-Za-z0-9+/]{86}==$/.test(file.sha512)
    )
  );
}

type Updater = Pick<
  AppUpdater,
  | 'autoDownload'
  | 'autoInstallOnAppQuit'
  | 'disableDifferentialDownload'
  | 'disableWebInstaller'
  | 'checkForUpdates'
  | 'downloadUpdate'
  | 'quitAndInstall'
> & {
  on(event: 'error', callback: () => void): void;
  on(
    event: 'download-progress',
    callback: (progress: { percent: number }) => void
  ): void;
};

export function desktopUpdates(
  updater: Updater,
  current: string,
  target: Download,
  send: (state: UpdateState) => void
) {
  // The user chooses both the download and the restart. The website serves
  // complete installers, without differential block maps or web installers.
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.disableDifferentialDownload = true;
  updater.disableWebInstaller = true;

  let state: UpdateState = { phase: 'idle', current };
  let manual = false;
  function change(next: UpdateState) {
    state = next;
    send(next);
  }

  async function check(automatic = false) {
    if (state.phase === 'checking') {
      if (!automatic) manual = true;
      return;
    }
    if (
      state.phase !== 'idle' &&
      state.phase !== 'current' &&
      state.phase !== 'error'
    )
      return;
    if (automatic && state.phase === 'error' && state.action !== 'check')
      return;
    manual = !automatic;
    change({ phase: 'checking', current });
    try {
      const result = await updater.checkForUpdates();
      if (!result || !validRelease(result.updateInfo, target))
        throw new Error('Missing or invalid GT Page release');
      change(
        result.isUpdateAvailable
          ? { phase: 'available', current, version: result.updateInfo.version }
          : { phase: 'current', current }
      );
    } catch {
      // Offline writing should be quiet. Show failures for explicit checks.
      change(
        manual
          ? { phase: 'error', action: 'check', current }
          : { phase: 'idle', current }
      );
    }
  }

  updater.on('download-progress', (progress) => {
    if (state.phase !== 'downloading' || !Number.isFinite(progress.percent))
      return;
    const percent = Math.min(100, Math.floor(progress.percent));
    if (percent > state.percent) change({ ...state, percent });
  });

  async function download() {
    if (state.phase !== 'available') return;
    const { version } = state;
    change({ phase: 'downloading', current, version, percent: 0 });
    try {
      await updater.downloadUpdate();
      change({ phase: 'ready', current, version });
    } catch {
      change({ phase: 'error', current, action: 'download' });
    }
  }

  function installFailed() {
    if (state.phase === 'installing')
      change({ phase: 'error', current, action: 'install' });
  }
  // Checks and downloads reject promises. Native installation can instead
  // report an error later, particularly during Mac signature verification.
  updater.on('error', installFailed);

  return {
    get state() {
      return state;
    },
    check,
    download,
    restart(close: () => void) {
      if (state.phase !== 'ready') return;
      change({ ...state, phase: 'installing' });
      close();
    },
    keepEditing() {
      if (state.phase === 'installing') change({ ...state, phase: 'ready' });
    },
    // NSIS and Linux may start modifying files immediately. Only hand off
    // after the window closed and all beforeunload guards have passed.
    installAfterClose() {
      if (state.phase !== 'installing') return false;
      try {
        updater.quitAndInstall(true, true);
      } catch {
        installFailed();
      }
      return true;
    },
  };
}

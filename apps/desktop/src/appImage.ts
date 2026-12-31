import type { WebContents, WebFrameMain } from 'electron';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { appId, appOrigin } from '../../page/src/library/platform.ts';

// Keep the portable copy separate from a system-installed Debian launcher.
const launcher = appId + '.AppImage';

type Paths = {
  image: string;
  icon: string;
  profile: string;
  home: string;
  dataHome?: string;
};

async function writeShortcut(paths: Paths) {
  const { image, home, dataHome } = paths;
  const data =
    dataHome && isAbsolute(dataHome) ? dataHome : join(home, '.local/share');
  const entry = join(data, 'applications', launcher + '.desktop');
  const icon = join(data, 'icons/hicolor/512x512/apps', launcher + '.png');

  // Desktop entries unescape string values before unquoting the Exec field.
  // Keep the entire path one argument and prevent field-code expansion.
  const executable = image.replace(/["$`\\%]/g, (character) => {
    if (character === '%') return '%%';
    if (character === '\\') return '\\\\\\\\';
    return '\\\\' + character;
  });
  const contents = `[Desktop Entry]
Type=Application
Name=GT Page
Exec="${executable}"
Icon=${launcher}
StartupWMClass=gt-page
Categories=Office;WordProcessor;
`;
  if (!(await stat(image)).isFile()) throw new Error('Missing AppImage');
  await mkdir(dirname(entry), { recursive: true });
  await mkdir(dirname(icon), { recursive: true });
  await writeFile(icon, await readFile(paths.icon), { flag: 'wx' });
  try {
    await writeFile(entry, contents, { flag: 'wx' });
  } catch (error) {
    await unlink(icon).catch(() => {});
    throw error;
  }
}

type Frame = Pick<WebFrameMain, 'url' | 'detached'>;

export function appImageShortcut(paths: Paths) {
  let offer: { frame: Frame; ready: boolean } | undefined;

  function reset() {
    offer = undefined;
  }

  async function request(frame: Frame | null, action: unknown) {
    if (
      !frame ||
      frame.detached ||
      (frame.url !== appOrigin + '/' && frame.url !== appOrigin + '/?safe=1')
    )
      return;

    if (action === 'offer') {
      const { image, profile } = paths;
      if (offer || !isAbsolute(image) || /[=\p{Cc}\p{Zl}\p{Zp}]/u.test(image))
        return;
      const pending = { frame, ready: false };
      offer = pending;
      try {
        // Claim the first launch once, including when the user chooses Skip.
        await writeFile(join(profile, 'appimage-shortcut-offered'), '', {
          flag: 'wx',
        });
      } catch {
        return;
      }
      if (offer !== pending || frame.detached) return;
      pending.ready = true;
      return image;
    }

    if (!offer || offer.frame !== frame) return false;
    if (action === 'skip') return reset();
    if (action !== 'add' || !offer.ready) return false;
    const pending = offer;
    pending.ready = false;
    try {
      await writeShortcut(paths);
      return true;
    } catch {
      // A failed write can be retried only from the original dialog.
      pending.ready = true;
      return false;
    }
  }
  return { request, reset };
}

export function registerAppImageSetup(contents: WebContents, paths: Paths) {
  const setup = appImageShortcut(paths);
  contents.on('did-navigate', setup.reset);
  contents.on('render-process-gone', setup.reset);
  contents.on('destroyed', setup.reset);
  contents.ipc.handle('appimage-setup', (event, action: unknown) => {
    if (contents.isDestroyed() || event.senderFrame !== contents.mainFrame)
      return;
    return setup.request(event.senderFrame, action);
  });
}

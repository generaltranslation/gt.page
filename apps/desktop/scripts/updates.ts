import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  macUpdateZip,
  updateIndexes,
} from '../../page/src/library/updateFiles.ts';

export const updateFeed = {
  provider: 'generic',
  url: 'https://gt.page/updates/',
} as const;

// Windows and Mac arrive at electron-builder already packaged. Include the
// config before signing. The Linux targets add their own config and package type.
export function updateConfig(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
) {
  const publisherName =
    platform === 'win32' ? env.GT_PAGE_WINDOWS_PUBLISHER?.trim() : undefined;
  return JSON.stringify({
    ...updateFeed,
    updaterCacheDirName: 'gt-page-desktop-updater',
    publisherName: publisherName || undefined,
  });
}

// The Mac archive is made by ditto after notarization, outside of builder.
// JSON is a YAML subset accepted by the same updater as the other targets.
export async function writeMacIndex(output: string, version: string) {
  const archive = join(output, macUpdateZip);
  const { size } = await stat(archive);
  if (!size) throw new Error('Empty macOS update archive');
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(archive)) hash.update(chunk);
  const sha512 = hash.digest('base64');
  await writeFile(
    join(output, updateIndexes.macos),
    JSON.stringify({
      version,
      files: [{ url: macUpdateZip, size, sha512 }],
      releaseDate: new Date().toISOString(),
    })
  );
  return updateIndexes.macos;
}

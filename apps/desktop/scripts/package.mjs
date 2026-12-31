import { execFileSync } from 'node:child_process';
import { cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packager } from '@electron/packager';
import manifest from '../package.json' with { type: 'json' };
import { downloadFiles } from '../../page/src/library/downloads.ts';
import { appId } from '../../page/src/library/platform.ts';
import { packageIcon } from './icon.mjs';
import {
  buildInstallers,
  installerTarget,
  linuxExecutable,
} from './installers.ts';
import { stageMacRuntime, wrapMacRuntime } from './localMac.ts';
import { macPackaging, verifyMacRelease } from './mac.ts';

const args = process.argv.slice(2);
const target = installerTarget(args);
const { platform, arch } = target ?? process;
const { release, keychainIdentity, options, localRuntime } = macPackaging(
  target ? [] : args,
  platform,
  process.env
);

// Stage only compiled files. Never copy a checkout, environment files or
// node_modules into a distributable build.
const dir = 'dist/app';
await rm(dir, { recursive: true, force: true });
await mkdir(dir);
const { name, productName, desktopName, version, license } = manifest;
await writeFile(
  dir + '/package.json',
  JSON.stringify({
    name,
    productName,
    desktopName,
    version,
    license,
    main: 'main.cjs',
    keychainIdentity,
  })
);
await cp('../../LICENSE.md', dir + '/LICENSE.md');
for (const file of ['main.cjs', 'preload.cjs', 'renderer', 'icon.png'])
  await cp('dist/' + file, dir + '/' + file, { recursive: true });

const runtime = 'dist/mac-runtime';
if (localRuntime) {
  await rm(runtime, { recursive: true, force: true });
  stageMacRuntime(runtime, manifest.devDependencies.electron);
}
const [folder] = await packager({
  dir: localRuntime ? runtime : dir,
  name: productName,
  platform,
  arch,
  executableName: platform === 'linux' ? linuxExecutable : productName,
  appBundleId: localRuntime ? appId + '.local.runtime' : appId,
  appCategoryType: 'public.app-category.productivity',
  electronVersion: manifest.devDependencies.electron,
  asar: true,
  prune: false,
  overwrite: true,
  icon: await packageIcon(platform),
  out: release ? 'dist/release' : 'dist/packages',
  ...options,
});
if (platform === 'darwin') {
  const app = join(folder, productName + '.app');
  if (release) verifyMacRelease(app);
  else wrapMacRuntime(app, dir, version);
  // Serve only finished archives. Downloading while packaging a new build
  // should still give the previous app, with its symlinks and metadata.
  const output = release ? 'dist/release' : 'dist/downloads';
  await mkdir(output, { recursive: true });
  const zip = release
    ? join(output, 'GT-Page-macOS-universal.zip')
    : join(output, downloadFiles.macos);
  const partial = zip + '.partial';
  try {
    execFileSync('ditto', [
      '-c',
      '-k',
      '--sequesterRsrc',
      '--keepParent',
      app,
      partial,
    ]);
    await rename(partial, zip);
  } finally {
    await rm(partial, { force: true });
  }
  console.log(zip);
} else {
  await buildInstallers(folder, platform, arch);
}
console.log(folder);

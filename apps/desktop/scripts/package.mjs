import { chmod, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packager } from '@electron/packager';
import manifest from '../package.json' with { type: 'json' };
import { appId } from '../../page/src/library/platform.ts';
import { packageIcon } from './icon.mjs';
import {
  buildInstallers,
  installerTarget,
  linuxExecutable,
} from './installers.ts';
import { stageMacRuntime, wrapMacRuntime } from './localMac.ts';
import { buildMacInstaller, macPackaging, verifyMacRelease } from './mac.ts';
import { updateConfig } from './updates.ts';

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
const extraResource = [];
if (release || platform === 'win32') {
  const config = 'dist/app-update.yml';
  await writeFile(config, updateConfig(platform, process.env));
  extraResource.push(config);
}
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
  extraResource,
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
  const output = release ? 'dist/release' : 'dist/downloads';
  await buildMacInstaller(app, options, output);
} else {
  // Electron Packager creates a private staging directory. The Debian
  // package preserves its mode when installing the app as root in /opt.
  if (platform === 'linux') await chmod(folder, 0o755);
  await buildInstallers(folder, platform, arch);
}
console.log(folder);

import { execFileSync } from 'node:child_process';
import { hash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { appId } from '../../page/src/library/platform.ts';
import manifest from '../package.json' with { type: 'json' };

// The Dock reads the launch bundle, not the BrowserWindow icon or app.setName.
// Keep the stock executable (and its name) for the development Keychain profile.
export async function developmentMacApp(
  dist: string,
  electron: string,
  makeIcon: () => Promise<string>
) {
  const { name, productName, version, devDependencies } = manifest;
  const bundle = resolve(dist, productName + '.app');
  const contents = join(bundle, 'Contents');
  const executable = join(contents, 'MacOS', 'Electron');
  const resources = join(contents, 'Resources');
  const entry = join(resources, 'app', 'package.json');
  // A pinned Dock item launches without the CLI's path argument. Reuse the
  // bundle across editor builds until its runtime or artwork changes.
  const pkg = JSON.stringify({
    name,
    productName,
    version,
    main: '../../../../main.cjs',
    runtime: devDependencies.electron + '-' + process.arch,
    iconHash: hash('sha256', readFileSync(join(dist, 'icon.png'))),
  });
  if (existsSync(entry) && readFileSync(entry, 'utf8') === pkg)
    return executable;

  const icon = await makeIcon();
  rmSync(bundle, { recursive: true, force: true });
  cpSync(resolve(electron, '../../..'), bundle, {
    recursive: true,
    verbatimSymlinks: true,
    mode: constants.COPYFILE_FICLONE,
  });
  const plist = join(contents, 'Info.plist');
  for (const [key, value] of Object.entries({
    CFBundleName: productName,
    CFBundleDisplayName: productName,
    CFBundleIdentifier: appId + '.dev',
  }))
    execFileSync('plutil', ['-replace', key, '-string', value, plist]);
  copyFileSync(icon, join(resources, 'electron.icns'));
  mkdirSync(join(resources, 'app'));
  writeFileSync(entry, pkg);
  return executable;
}

// macOS identifies ad-hoc apps by their code hash, which covers the bundled
// resources. Keep the Electron app identical across editor builds. The outer
// app's signature covers both the changing editor and the nested runtime.
export function stageMacRuntime(directory: string, electronVersion: string) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({
      name: 'gt-page-desktop',
      productName: 'GT Page',
      version: electronVersion,
      main: 'main.cjs',
      keychainIdentity: 'local:runtime',
    })
  );
  // From Contents/Frameworks/GT Page.app/Contents/Resources to the outer app.
  writeFileSync(
    join(directory, 'main.cjs'),
    "require(require('node:path').resolve(process.resourcesPath, '../../../../Resources/app/main.cjs'));\n"
  );
}

export function wrapMacRuntime(app: string, editor: string, version: string) {
  const contents = join(app, 'Contents');
  const runtime = join(contents, 'Frameworks', 'GT Page.app');
  const resources = join(contents, 'Resources');
  const executable = join(contents, 'MacOS', 'GT Page');

  renameSync(app, app + '.runtime');
  mkdirSync(join(contents, 'Frameworks'), { recursive: true });
  renameSync(app + '.runtime', runtime);
  mkdirSync(resources);
  mkdirSync(join(contents, 'MacOS'));
  renameSync(editor, join(resources, 'app'));
  copyFileSync(
    join(runtime, 'Contents', 'Resources', 'electron.icns'),
    join(resources, 'electron.icns')
  );
  execFileSync(
    'plutil',
    ['-convert', 'xml1', '-o', join(contents, 'Info.plist'), '-'],
    {
      input: JSON.stringify({
        CFBundleName: 'GT Page',
        CFBundleExecutable: 'GT Page',
        CFBundleIdentifier: 'com.generaltranslation.page.local',
        CFBundleIconFile: 'electron.icns',
        CFBundlePackageType: 'APPL',
        CFBundleShortVersionString: version,
        CFBundleVersion: version,
        LSApplicationCategoryType: 'public.app-category.productivity',
      }),
    }
  );
  execFileSync('xcrun', [
    'clang',
    '-Os',
    '-mmacosx-version-min=13.0',
    '-arch',
    process.arch === 'x64' ? 'x86_64' : process.arch,
    join(import.meta.dirname, 'launchMac.c'),
    '-o',
    executable,
  ]);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', runtime]);
  execFileSync('codesign', ['--force', '--sign', '-', app]);
  execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
}

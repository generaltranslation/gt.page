import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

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

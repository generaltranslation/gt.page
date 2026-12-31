import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import {
  developmentMacApp,
  stageMacRuntime,
  wrapMacRuntime,
} from '../scripts/localMac.ts';
import { macPackaging, verifyMacRelease } from '../scripts/mac.ts';
import { credentialProfile } from '../src/secureStorage.ts';

const env = {
  GT_PAGE_MAC_SIGN_IDENTITY: 'Developer ID Application: Example (AB01234567)',
  GT_PAGE_MAC_NOTARY_PROFILE: 'example',
};
const app = 'GT Page.app';

test(
  'Mac development shows GT Page in the Dock and leaves Electron untouched',
  { skip: process.platform !== 'darwin' },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'gt-page-dev-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const stock = join(root, 'Electron.app', 'Contents');
    const electron = join(stock, 'MacOS', 'Electron');
    mkdirSync(join(stock, 'MacOS'), { recursive: true });
    mkdirSync(join(stock, 'Resources'));
    copyFileSync('/bin/echo', electron);
    const icon = join('Resources', 'electron.icns');
    writeFileSync(join(stock, icon), 'Electron');
    const plist = JSON.stringify({
      CFBundleName: 'Electron',
      CFBundleDisplayName: 'Electron',
      CFBundleIdentifier: 'com.github.Electron',
      CFBundleIconFile: 'electron.icns',
    });
    writeFileSync(join(stock, 'Info.plist'), plist);
    writeFileSync(join(root, 'icon.png'), 'GT');
    const makeIcon = t.mock.fn(async () => join(root, 'icon.png'));
    const launch = () => developmentMacApp(root, electron, makeIcon);
    const contents = join(root, app, 'Contents');
    assert.equal(await launch(), join(contents, 'MacOS', 'Electron'));
    const info = JSON.parse(
      execFileSync(
        'plutil',
        ['-convert', 'json', '-o', '-', join(contents, 'Info.plist')],
        { encoding: 'utf8' }
      )
    );
    assert.equal(info.CFBundleName, 'GT Page');
    assert.equal(info.CFBundleDisplayName, 'GT Page');
    assert.equal(info.CFBundleIdentifier, 'com.generaltranslation.page.dev');
    assert.equal(
      readFileSync(join(contents, 'Resources', info.CFBundleIconFile), 'utf8'),
      'GT'
    );
    assert.equal(readFileSync(join(stock, 'Info.plist'), 'utf8'), plist);
    assert.equal(readFileSync(join(stock, icon), 'utf8'), 'Electron');
    const entry = join(contents, 'Resources', 'app');
    const { main } = JSON.parse(
      readFileSync(join(entry, 'package.json'), 'utf8')
    );
    assert.equal(resolve(entry, main), join(root, 'main.cjs'));
    await launch();
    assert.equal(makeIcon.mock.callCount(), 1);
  }
);

test('only local Mac builds use a separate development runtime', (t) => {
  const build = macPackaging([], 'darwin', env);
  assert.equal(build.localRuntime, true);
  assert.deepEqual(build.options, {});
  for (const platform of ['win32', 'linux'] as const) {
    const other = macPackaging([], platform, env);
    assert.equal(other.keychainIdentity, undefined);
    assert.equal(other.localRuntime, false);
  }
  const directory = mkdtempSync(join(tmpdir(), 'gt-page-runtime-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  stageMacRuntime(directory, '45.8.3');
  const local = credentialProfile('darwin', directory, '45.8.3');
  assert.equal(local.appName, 'GT Page Local');
  assert.equal(local.keychainIdentity, 'local:45.8.3');
});

test(
  'rebuilding a local Mac app changes only the outer signature and forwards arguments',
  { skip: process.platform !== 'darwin' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'gt-page-rebuild-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    // Use a tiny executable in place of Electron. Exercise the real native
    // launcher and signatures without accessing any of the user's keychains.
    function build(revision: string) {
      const bundle = join(root, revision, app);
      const contents = join(bundle, 'Contents');
      const editor = join(root, 'editor');
      mkdirSync(editor);
      writeFileSync(join(editor, 'main.cjs'), revision);
      mkdirSync(join(contents, 'MacOS'), { recursive: true });
      mkdirSync(join(contents, 'Resources'));
      copyFileSync('/bin/echo', join(contents, 'MacOS', 'GT Page'));
      writeFileSync(join(contents, 'Resources', 'electron.icns'), 'icon');
      writeFileSync(
        join(contents, 'Info.plist'),
        `<plist version="1.0"><dict>
        <key>CFBundleExecutable</key><string>GT Page</string>
        <key>CFBundleIdentifier</key><string>com.generaltranslation.page.local.runtime</string>
        <key>CFBundlePackageType</key><string>APPL</string>
      </dict></plist>`
      );
      wrapMacRuntime(bundle, editor, '0.0.1');
      assert.equal(
        execFileSync(
          join(contents, 'MacOS', 'GT Page'),
          ['--safe', 'two words'],
          {
            encoding: 'utf8',
          }
        ),
        '--safe two words\n'
      );
      const signature = (path: string) =>
        execFileSync('codesign', ['--display', '--requirements', '-', path], {
          stdio: ['ignore', 'pipe', 'pipe'],
          encoding: 'utf8',
        });
      return {
        outer: signature(bundle),
        runtime: signature(join(contents, 'Frameworks', app)),
      };
    }
    const first = build('first');
    const second = build('second');
    assert.match(first.runtime, /cdhash/);
    assert.equal(first.runtime, second.runtime);
    assert.notEqual(first.outer, second.outer);
  }
);

test('release packaging requires a Mac, a specific Developer ID and notarization', () => {
  const release = ['--release'];
  assert.throws(() => macPackaging(['--releas'], 'darwin', env));
  assert.throws(() => macPackaging(release, 'linux', env));
  for (const identity of [
    '',
    '-',
    'Developer ID Application:',
    'Apple Development: Example (AB01234567)',
  ])
    assert.throws(
      () =>
        macPackaging(release, 'darwin', {
          ...env,
          GT_PAGE_MAC_SIGN_IDENTITY: identity,
        }),
      /GT_PAGE_MAC_SIGN_IDENTITY/
    );
  assert.throws(
    () =>
      macPackaging(release, 'darwin', {
        ...env,
        GT_PAGE_MAC_NOTARY_PROFILE: ' ',
      }),
    /GT_PAGE_MAC_NOTARY_PROFILE/
  );
});

test('releases keep the same team across updates and verify the stapled app without re-signing', () => {
  const build = macPackaging(['--release'], 'darwin', env);
  assert.equal(build.release, true);
  assert.equal(build.localRuntime, false);
  assert.equal(build.options.arch, 'universal');
  assert.equal(build.keychainIdentity, 'team:AB01234567');
  assert.equal(
    build.keychainIdentity,
    macPackaging(['--release'], 'darwin', env).keychainIdentity
  );
  const { osxSign, osxNotarize } = build.options;
  assert.equal(osxSign?.identity, env.GT_PAGE_MAC_SIGN_IDENTITY);
  assert.equal(osxSign?.continueOnError, false);
  assert.deepEqual(osxSign?.optionsForFile(), {
    hardenedRuntime: true,
    entitlements: ['com.apple.security.cs.allow-jit'],
  });
  assert.deepEqual(osxNotarize, {
    keychainProfile: env.GT_PAGE_MAC_NOTARY_PROFILE,
  });
  const calls: string[][] = [];
  verifyMacRelease(app, (file, args) => calls.push([file, ...args]));
  assert.deepEqual(calls, [
    [
      'lipo',
      app + '/Contents/MacOS/GT Page',
      '-verify_arch',
      'x86_64',
      'arm64',
    ],
    ['codesign', '--verify', '--deep', '--strict', app],
    ['xcrun', 'stapler', 'validate', app],
    ['spctl', '--assess', '--type', 'execute', app],
  ]);
  for (const [tool] of calls)
    assert.throws(
      () =>
        verifyMacRelease(app, (file) => {
          if (file === tool) throw new Error('Verification failed');
        }),
      /Verification failed/
    );
});

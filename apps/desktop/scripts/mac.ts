import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Options } from '@electron/packager';
import { Arch, Platform, build, type CliOptions } from 'electron-builder';
import { downloadFiles } from '../../page/src/library/downloads.ts';
import { appId } from '../../page/src/library/platform.ts';
import { macUpdateZip } from '../../page/src/library/updateFiles.ts';
import { macInstallerBackground } from './macInstaller.ts';
import { writeMacIndex } from './updates.ts';
import manifest from '../package.json' with { type: 'json' };

export function macPackaging(
  args: string[],
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
) {
  if (!args.length) {
    const localRuntime = platform === 'darwin';
    return {
      release: false,
      localRuntime,
      keychainIdentity: undefined,
      options: {},
    };
  }
  if (args.length !== 1 || args[0] !== '--release')
    throw new Error(
      'Expected a local build, --target=windows, --target=linux-x64, --target=linux-arm64 or --release for macOS.'
    );
  if (platform !== 'darwin')
    throw new Error('A Mac is required for release signing.');

  const identity = env.GT_PAGE_MAC_SIGN_IDENTITY?.trim();
  const team = identity?.match(
    /^Developer ID Application: .+ \(([A-Z0-9]{10})\)$/
  )?.[1];
  if (!identity || !team)
    throw new Error(
      'Set GT_PAGE_MAC_SIGN_IDENTITY to the full Developer ID Application certificate name.'
    );
  const keychainProfile = env.GT_PAGE_MAC_NOTARY_PROFILE?.trim();
  if (!keychainProfile)
    throw new Error(
      'Set GT_PAGE_MAC_NOTARY_PROFILE to your notarytool Keychain profile name.'
    );

  return {
    release: true,
    keychainIdentity: 'team:' + team,
    localRuntime: false,
    options: {
      // Safari reports an Intel Mac on Apple silicon too. Ship one signed app.
      arch: 'universal',
      osxSign: {
        identity,
        // Packager otherwise treats a failed signature as a warning.
        continueOnError: false,
        preEmbedProvisioningProfile: false,
        optionsForFile: () => ({
          hardenedRuntime: true,
          entitlements: ['com.apple.security.cs.allow-jit'],
        }),
      },
      osxNotarize: { keychainProfile },
    } satisfies Pick<Options, 'arch' | 'osxSign' | 'osxNotarize'>,
  };
}

export function verifyMacRelease(
  app: string,
  run: (file: string, args: string[]) => void = execFileSync
) {
  // Packager already signed, notarized and stapled this app. Never re-sign it.
  run('lipo', [
    app + '/Contents/MacOS/GT Page',
    '-verify_arch',
    'x86_64',
    'arm64',
  ]);
  run('codesign', ['--verify', '--deep', '--strict', app]);
  run('xcrun', ['stapler', 'validate', app]);
  run('spctl', ['--assess', '--type', 'execute', app]);
}

export async function buildMacInstaller(
  app: string,
  { osxSign, osxNotarize }: ReturnType<typeof macPackaging>['options'],
  output: string,
  buildPackages: (options: CliOptions) => Promise<string[]> = build,
  run: (file: string, args: string[]) => void = execFileSync
) {
  // Build out of sight of the download route until all checks have passed.
  await mkdir(output, { recursive: true });
  const staging = await mkdtemp(join(output, '.installer-'));
  const dmg = join(staging, downloadFiles.macos);
  try {
    await buildPackages({
      prepackaged: app,
      publish: 'never',
      targets: osxSign
        ? Platform.MAC.createTarget('dmg', Arch.universal)
        : Platform.MAC.createTarget('dmg'),
      config: {
        appId,
        directories: { output: staging },
        publish: null,
        dmg: {
          artifactName: downloadFiles.macos,
          title: 'Install GT Page',
          icon: 'dist/GT.icns',
          background: await macInstallerBackground(staging),
          iconSize: 96,
          iconTextSize: 13,
          contents: [
            { type: 'file', x: 104, y: 220 },
            { type: 'link', path: '/Applications', x: 326, y: 220 },
          ],
          writeUpdateInfo: false,
        },
      },
    });
    const files: string[] = [downloadFiles.macos];
    if (osxSign) {
      run('codesign', ['--sign', osxSign.identity, '--timestamp', dmg]);
      run('xcrun', [
        'notarytool',
        'submit',
        dmg,
        '--keychain-profile',
        osxNotarize.keychainProfile,
        '--wait',
      ]);
      run('xcrun', ['stapler', 'staple', dmg]);
      run('xcrun', ['stapler', 'validate', dmg]);
      run('spctl', [
        '--assess',
        '--type',
        'open',
        '--context',
        'context:primary-signature',
        dmg,
      ]);
      // Squirrel.Mac needs the verified app in a ZIP, including its symlinks.
      const zip = join(staging, macUpdateZip);
      run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip]);
      files.push(macUpdateZip, await writeMacIndex(staging, manifest.version));
    }
    for (const file of files)
      await rename(join(staging, file), join(output, file));
    console.log(join(output, downloadFiles.macos));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

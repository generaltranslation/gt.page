import { execFileSync } from 'node:child_process';
import type { Options } from '@electron/packager';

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
  if (!team)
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

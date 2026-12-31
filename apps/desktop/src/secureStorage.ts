import type { SafeStorage } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type CredentialStorage = {
  directory: string;
  // Only macOS may ask the user to authorize this build at startup.
  keychainIdentity?: string;
  safeStorage: Pick<
    SafeStorage,
    'isAsyncEncryptionAvailable' | 'encryptStringAsync' | 'decryptStringAsync'
  >;
};

// Electron names its macOS Keychain item after the app. Each development
// runtime needs its own item and the matching encrypted files.
export function credentialProfile(
  platform: NodeJS.Platform,
  packagedPath: string | undefined,
  electronVersion: string
) {
  if (platform !== 'darwin') return {};
  if (packagedPath === undefined)
    return {
      appName: 'GT Page Dev',
      folder: 'dev-credentials',
      keychainIdentity: 'dev:' + electronVersion,
    };
  const manifest = join(packagedPath, 'package.json');
  const identity: unknown = JSON.parse(
    readFileSync(manifest, 'utf8')
  ).keychainIdentity;
  if (identity === 'local:runtime')
    return {
      appName: 'GT Page Local',
      folder: 'local-credentials',
      keychainIdentity: 'local:' + electronVersion,
    };
  // An unrecognized Mac package must wait for an explicit account check.
  return {
    keychainIdentity:
      typeof identity === 'string' && identity ? identity : randomUUID(),
  };
}

export function replaceFile(path: string, data: Buffer | string) {
  // Create the private directory on first save, so a read-only profile
  // reports a connection error without disrupting local editing.
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = path + '.' + randomUUID();
  writeFileSync(temporary, data, { flag: 'wx', mode: 0o600 });
  renameSync(temporary, path);
}

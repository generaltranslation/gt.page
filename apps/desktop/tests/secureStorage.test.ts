import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { credentialProfile, replaceFile } from '../src/secureStorage.ts';

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'gt-page-credentials-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function packaged(keychainIdentity?: string) {
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ keychainIdentity })
    );
    return credentialProfile('darwin', dir, '45');
  }
  return { dir, packaged };
}

test('Mac development builds reuse their own Keychain item and encrypted files', (t) => {
  const { dir, packaged } = fixture(t);
  const dev = credentialProfile('darwin', undefined, '45');
  const local = packaged('local:runtime');
  assert.deepEqual(dev, {
    appName: 'GT Page Dev',
    folder: 'dev-credentials',
    keychainIdentity: 'dev:45',
  });
  assert.deepEqual(local, {
    appName: 'GT Page Local',
    folder: 'local-credentials',
    keychainIdentity: 'local:45',
  });
  assert.deepEqual(packaged('local:runtime'), local);
  assert.deepEqual(credentialProfile('darwin', dir, '46'), {
    ...local,
    keychainIdentity: 'local:46',
  });
  const file = 'chatgpt.enc';
  writeFileSync(join(dir, file), 'previous');
  for (const profile of [dev, local]) {
    const folder = join(dir, profile.folder);
    replaceFile(join(folder, file), profile.appName);
    if (process.platform !== 'win32')
      assert.equal(statSync(folder).mode & 0o777, 0o700);
  }
  assert.equal(readFileSync(join(dir, file), 'utf8'), 'previous');
  for (const profile of [dev, local])
    assert.equal(
      readFileSync(join(dir, profile.folder, file), 'utf8'),
      profile.appName
    );
});

test('only recognized Mac dev builds change the app name and credential folder', (t) => {
  const { dir, packaged } = fixture(t);
  for (const keychainIdentity of [
    'team:AB01234567',
    'local:runtime-old',
    'dev:45',
  ])
    assert.deepEqual(packaged(keychainIdentity), { keychainIdentity });
  const unknown = packaged();
  assert.equal(unknown.appName, undefined);
  assert.equal(unknown.folder, undefined);
  assert.notEqual(unknown.keychainIdentity, packaged().keychainIdentity);
  for (const platform of ['linux', 'win32'] as const) {
    assert.deepEqual(credentialProfile(platform, dir, '45'), {});
    assert.deepEqual(credentialProfile(platform, undefined, '45'), {});
  }
});

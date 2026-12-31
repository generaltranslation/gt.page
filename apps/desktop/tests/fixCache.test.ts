import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { createFixCache } from '../src/fixCache.ts';

const scope = 'a'.repeat(64);
const other = 'b'.repeat(64);
const key = (n: number) => n.toString(16).padStart(64, '0');
const fix = { original: 'private draft', replacement: 'private fix' };
const entry = { key: key(1), fix };
const cap = 2 * 1024 * 1024;

function setup(t: TestContext, overhead = 32) {
  const directory = mkdtempSync(join(tmpdir(), 'gt-fixes-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'chatgpt-fixes.enc');
  // Stand in for safeStorage with an opaque handle. Only the test process
  // knows the plaintext. Padding simulates ciphertext size and overhead.
  const vault = new Map<string, string>();
  const safeStorage = {
    isAsyncEncryptionAvailable: t.mock.fn(async () => true),
    encryptStringAsync: t.mock.fn(async (value: string) => {
      const code = crypto.randomUUID();
      vault.set(code, value);
      const buffer = Buffer.alloc(Buffer.byteLength(value) + overhead);
      buffer.write(code);
      return buffer;
    }),
    decryptStringAsync: t.mock.fn(async (buffer: Buffer) => {
      const result = vault.get(buffer.toString('utf8', 0, 36));
      if (!result) throw new Error('Unknown handle');
      return { result, shouldReEncrypt: false };
    }),
  };
  const restart = () => createFixCache({ directory, safeStorage });
  return { directory, path, safeStorage, restart, cache: restart() };
}

test('persists only encrypted fixes, deletions and explicit declines and keeps reads local', async (t) => {
  const { cache, path, restart, safeStorage } = setup(t);
  const deletion = { replacement: '' };
  const declined = { replacement: null };
  await cache.put(scope, [
    entry,
    { key: key(2), fix: deletion },
    { key: key(3), fix: declined },
  ]);
  if (process.platform !== 'win32')
    assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.doesNotMatch(readFileSync(path, 'utf8'), /private|replacement/);
  const reopened = restart();
  assert.deepEqual(
    await reopened.get(scope, [key(2), key(4), key(3), key(1)]),
    [deletion, null, declined, fix]
  );
  assert.deepEqual(await reopened.get(scope, [key(1)]), [fix]);
  assert.equal(safeStorage.decryptStringAsync.mock.callCount(), 1);
  assert.equal(safeStorage.encryptStringAsync.mock.callCount(), 1);
  await reopened.clear();
  assert.equal(existsSync(path), false);
  assert.deepEqual(await reopened.get(scope, [key(1)]), [null]);
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
});

test('changing scope discards previous results both in memory and on disk', async (t) => {
  const { cache, restart } = setup(t);
  await cache.put(scope, [entry]);
  assert.deepEqual(await cache.get(other, [key(1)]), [null]);
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
  await cache.put(other, [entry]);
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
  assert.deepEqual(await restart().get(other, [key(1)]), [null]);
});

test('a hit never extends the 30-day lifetime', async (t) => {
  const { cache, restart } = setup(t);
  const start = Date.UTC(2026, 0, 1);
  const now = t.mock.method(Date, 'now', () => start);
  await cache.put(scope, [entry]);
  const expires = start + 30 * 24 * 60 * 60 * 1000;
  now.mock.mockImplementation(() => expires - 1);
  assert.deepEqual(await cache.get(scope, [key(1)]), [fix]);
  now.mock.mockImplementation(() => expires);
  assert.deepEqual(await cache.get(scope, [key(1)]), [null]);
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
});

test('evicts least recently used fixes beyond 2048 records', async (t) => {
  const { cache, restart } = setup(t);
  await cache.put(
    scope,
    Array.from({ length: 2048 }, (_, i) => ({ key: key(i), fix }))
  );
  await cache.get(scope, [key(0)]);
  await cache.put(scope, [{ key: key(2048), fix }]);
  assert.deepEqual(await restart().get(scope, [key(0), key(1), key(2048)]), [
    fix,
    null,
    fix,
  ]);
});

test('keeps ciphertext under two MiB including platform overhead', async (t) => {
  const { cache, restart, path, safeStorage } = setup(t, 256 * 1024);
  const long = { replacement: 'x'.repeat(3800) };
  await cache.put(
    scope,
    Array.from({ length: 500 }, (_, i) => ({ key: key(i), fix: long }))
  );
  assert.ok(safeStorage.encryptStringAsync.mock.callCount() > 1);
  assert.ok(statSync(path).size <= cap);
  assert.deepEqual(await restart().get(scope, [key(0), key(499)]), [
    null,
    long,
  ]);
});

test('rejects oversized and unreadable files and ignores malformed entries', async (t) => {
  const { path, restart, safeStorage } = setup(t);
  writeFileSync(path, Buffer.alloc(cap + 1));
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
  assert.equal(safeStorage.decryptStringAsync.mock.callCount(), 0);
  writeFileSync(path, Buffer.alloc(32));
  assert.deepEqual(await restart().get(scope, [key(1)]), [null]);
  const savedAt = Date.now();
  const records = [
    null,
    { ...entry, savedAt },
    { key: key(2), savedAt, fix: { replacement: 'line\nbreak' } },
    { key: key(3), savedAt, fix: { replacement: 42 } },
    { key: key(4), savedAt, fix: { ...fix, original: 23 } },
    { key: key(5), savedAt, fix: { replacement: 'x'.repeat(4001) } },
    { key: key(6), savedAt: savedAt + 86_400_000, fix },
    { key: 'bad key', savedAt, fix },
  ];
  writeFileSync(
    path,
    await safeStorage.encryptStringAsync(JSON.stringify({ scope, records }))
  );
  assert.deepEqual(
    await restart().get(scope, [
      key(1),
      key(2),
      key(3),
      key(4),
      key(5),
      key(6),
      'bad key',
    ]),
    [fix, null, null, null, null, null, null]
  );
});

test('retains fixes in memory when keychain or file replacement fails and removes temporary files', async (t) => {
  const { directory, path, cache, safeStorage } = setup(t);
  safeStorage.isAsyncEncryptionAvailable.mock.mockImplementationOnce(
    async () => false
  );
  await cache.put(scope, [entry]);
  assert.equal(existsSync(path), false);
  assert.deepEqual(await cache.get(scope, [key(1)]), [fix]);
  mkdirSync(path);
  await cache.put(scope, [{ key: key(2), fix }]);
  assert.deepEqual(await cache.get(scope, [key(2)]), [fix]);
  assert.deepEqual(readdirSync(directory), ['chatgpt-fixes.enc']);
});

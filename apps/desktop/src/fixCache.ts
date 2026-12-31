import { randomUUID } from 'node:crypto';
import { open, readFile, rename, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fixLimits } from '../../page/src/editor/fixLimits.ts';
import type { CredentialStorage } from './secureStorage.ts';

const maxBytes = 2 * 1024 * 1024;
const maxRecords = 2048;
const lifetime = 30 * 24 * 60 * 60 * 1000;
const digest = /^[a-f0-9]{64}$/;

export type CachedFix = { replacement: string | null; original?: string };
type Entry = { key: string; fix: CachedFix };
type Saved = Entry & { savedAt: number };

function fresh(savedAt: number, now: number) {
  return (
    Number.isSafeInteger(savedAt) && savedAt <= now && savedAt > now - lifetime
  );
}

function checked(value: unknown): CachedFix | undefined {
  if (!value || typeof value !== 'object') return;
  const { replacement, original } = value as Record<string, unknown>;
  if (replacement === null) return { replacement };
  if (
    typeof replacement !== 'string' ||
    replacement.length > fixLimits.text ||
    (replacement && !replacement.trim()) ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(replacement)
  )
    return;
  if (original === undefined) return { replacement };
  if (
    typeof original !== 'string' ||
    !original.trim() ||
    original.length > fixLimits.text + 2 * fixLimits.context ||
    !replacement ||
    original === replacement
  )
    return;
  return { replacement, original };
}

async function replace(path: string, data: Buffer) {
  const temporary = path + '.' + randomUUID();
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

// The main process serializes these operations with profile changes. Keep a
// single scope and never store passages or account identifiers as lookup keys.
export function createFixCache({ directory, safeStorage }: CredentialStorage) {
  const path = join(directory, 'chatgpt-fixes.enc');
  const records = new Map<string, Saved>();
  let scope: string | undefined;

  function remember(entry: Saved, now: number) {
    if (
      !entry ||
      typeof entry.key !== 'string' ||
      !digest.test(entry.key) ||
      !fresh(entry.savedAt, now)
    )
      return;
    const fix = checked(entry.fix);
    if (!fix) return;
    const { key, savedAt } = entry;
    records.delete(key);
    records.set(key, { key, fix, savedAt });
    if (records.size > maxRecords) records.delete(records.keys().next().value!);
  }

  async function clear() {
    records.clear();
    await unlink(path).catch(() => {});
  }

  async function select(next: string) {
    if (next === scope) return;
    const first = scope === undefined;
    scope = next;
    if (!first) return clear();
    try {
      const file = await stat(path);
      if (!file.isFile()) return;
      if (file.size > maxBytes) return clear();
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
      const { result } = await safeStorage.decryptStringAsync(
        await readFile(path)
      );
      const data = JSON.parse(result);
      if (data.scope !== scope) return clear();
      if (!Array.isArray(data.records) || data.records.length > maxRecords)
        return;
      const now = Date.now();
      for (const entry of data.records) remember(entry, now);
    } catch {
      // A missing, unreadable or corrupt cache is a miss.
    }
  }

  async function get(
    next: string,
    keys: string[]
  ): Promise<(CachedFix | null)[]> {
    if (!digest.test(next)) return keys.map(() => null);
    await select(next);
    const now = Date.now();
    return keys.map((key) => {
      const entry = records.get(key);
      if (!entry) return null;
      records.delete(key);
      if (!fresh(entry.savedAt, now)) return null;
      // Update recency in memory. Reads never extend the lifetime or write.
      records.set(key, entry);
      return { ...entry.fix };
    });
  }

  async function put(next: string, entries: Entry[]) {
    if (!digest.test(next) || !entries.length) return;
    await select(next);
    const now = Date.now();
    for (const { key, savedAt } of records.values())
      if (!fresh(savedAt, now)) records.delete(key);
    for (const entry of entries) remember({ ...entry, savedAt: now }, now);
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return;
      const snapshot = [...records.values()];
      while (snapshot.length) {
        const text = JSON.stringify({ scope, records: snapshot });
        const bytes = Buffer.byteLength(text);
        const encrypted =
          bytes <= maxBytes
            ? await safeStorage.encryptStringAsync(text)
            : undefined;
        if (encrypted && encrypted.byteLength <= maxBytes) {
          await replace(path, encrypted);
          while (records.size > snapshot.length)
            records.delete(records.keys().next().value!);
          return;
        }
        // Allow for platform-specific encryption overhead. Drop a fraction
        // of the coldest entries so we don't rewrite the file for each eviction.
        const size = encrypted?.byteLength ?? bytes;
        const keep = Math.min(0.95, maxBytes / size);
        snapshot.splice(0, Math.ceil(snapshot.length * (1 - keep)));
      }
    } catch {
      // Fixes remain available in memory even if the keychain or disk is unavailable.
    }
  }

  return { get, put, clear };
}

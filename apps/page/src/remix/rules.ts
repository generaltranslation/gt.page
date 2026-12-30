import { formatMessage, UserError } from '../editor/locale.ts';
import { ruleStorageErrors as errors } from './errors.ts';

export type Rule = {
  id: string;
  name: string;
  description: string;
  color: string;
  source: string;
};

export const ruleLimits = {
  name: 64,
  description: 240,
  source: 16_384,
  count: 20,
  sample: 4000,
  text: 1_000_000,
  matches: 500,
} as const;

export const ruleIdPattern = /^[a-z][a-z0-9-]{0,47}$/;
export const ruleColorPattern = /^#[0-9a-fA-F]{6}$/;

function field(key: 'name' | 'description' | 'source', value: unknown) {
  const limit = ruleLimits[key];
  if (typeof value !== 'string' || value.length > limit || !value.trim())
    throw new UserError(formatMessage(errors[key], { limit }));
  return value;
}

// Rebuild a plain object at both boundaries. Never retain sample text, tool
// arguments or document data alongside a rule.
export function parseRule(value: unknown): Rule {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new UserError(errors.invalid);
  const { id, name, description, color, source } = value as Record<
    string,
    unknown
  >;
  if (typeof id !== 'string' || !ruleIdPattern.test(id))
    throw new UserError(errors.id);
  if (typeof color !== 'string' || !ruleColorPattern.test(color))
    throw new UserError(errors.color);
  return {
    id,
    name: field('name', name),
    description: field('description', description),
    color,
    source: field('source', source),
  };
}

function limitError() {
  return new UserError(
    formatMessage(errors.limit, { limit: ruleLimits.count })
  );
}

export function changeRules(
  saved: Rule[],
  previous: Rule | null,
  next: Rule | null
) {
  const id = previous?.id ?? next?.id;
  if (!id || (next && next.id !== id)) throw new UserError(errors.id);
  const current = saved.find((rule) => rule.id === id);
  if (
    previous
      ? !current ||
        current.name !== previous.name ||
        current.description !== previous.description ||
        current.color !== previous.color ||
        current.source !== previous.source
      : current
  )
    throw new UserError(errors.changed);

  const updated = saved.filter((rule) => rule.id !== id);
  if (next) updated.push(next);
  if (updated.length > ruleLimits.count) throw limitError();
  // Match the object store's key ordering on reload.
  return updated.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function openRules() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gt-page-rules', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('rules', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((cause) => {
    throw new UserError(errors.access, { cause });
  });
}

// Check the preview's original value and write inside one transaction so
// another tab cannot replace it between the comparison and the commit.
async function run(change?: { previous: Rule | null; next: Rule | null }) {
  const db = await openRules();
  try {
    return await new Promise<Rule[]>((resolve, reject) => {
      const tx = db.transaction('rules', change ? 'readwrite' : 'readonly');
      const store = tx.objectStore('rules');
      const request = store.getAll(undefined, ruleLimits.count + 1);
      let rules: Rule[];
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(rules);
      request.onsuccess = () => {
        try {
          if (request.result.length > ruleLimits.count) throw limitError();
          rules = request.result.map(parseRule);
          if (!change) return;
          const { previous, next } = change;
          rules = changeRules(rules, previous, next);
          if (next) store.put(next);
          else if (previous) store.delete(previous.id);
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  } catch (cause) {
    if (cause instanceof UserError) throw cause;
    const full =
      cause instanceof DOMException && cause.name === 'QuotaExceededError';
    throw new UserError(full ? errors.quota : errors.access, { cause });
  } finally {
    db.close();
  }
}

export function loadRules() {
  return run();
}

export async function writeRule(previous: Rule | null, next: Rule | null) {
  return run({
    previous: previous === null ? null : parseRule(previous),
    next: next === null ? null : parseRule(next),
  });
}

import { GitHubError } from './githubApi.ts';

export const pageSize = 100;

export function record(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new GitHubError('unavailable');
  return data as Record<string, unknown>;
}

export function repository(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 256 &&
    /^[\w-]+\/[\w.-]+$/.test(value) &&
    !value.endsWith('/.') &&
    !value.endsWith('/..')
  );
}

export function validPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.length <= 4096 &&
    !/[\\\p{Cc}\p{Cs}]/u.test(path) &&
    path
      .split('/')
      .every(
        (part) =>
          part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git'
      )
  );
}

export function ref(value: unknown): value is string {
  return (
    validPath(value) &&
    !value.startsWith('-') &&
    !value.endsWith('.') &&
    !value
      .split('/')
      .some((part) => part.startsWith('.') || part.endsWith('.lock')) &&
    !value.includes('..') &&
    !value.includes('@{') &&
    !/[[ ~^:?*]/.test(value)
  );
}

export function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validText(value: unknown): value is string {
  return typeof value === 'string' && !/[\0\p{Cs}]/u.test(value);
}

export function validMessage(value: unknown): value is string {
  return validText(value) && !!value.trim() && value.length <= 1000;
}

export function encodePath(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function contents(base: string, path: string, branch: string) {
  return (
    base +
    '/contents/' +
    encodePath(path) +
    '?ref=' +
    encodeURIComponent(branch)
  );
}

export function hash(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(value)
  );
}

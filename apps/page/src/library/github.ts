import { markdownFile, readMarkdownFile } from './documents.ts';
import { githubErrors } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';

export type GitHubFile = { url: string; rawUrl: string; name: string };

export function githubFromPath(pathname: string) {
  if (!pathname.startsWith('/gh/')) return;
  let url = pathname.slice(4);
  // A whole encoded URL has a separate layer of escaping around the
  // filename. Leave normal path segments for githubFile to decode once.
  if (!url.includes('/')) {
    try {
      url = decodeURIComponent(url);
    } catch {
      return;
    }
  }
  // TanStack Start collapses the double slash in /gh/https://github.com/…
  return githubFile(url.replace(/^https:\/(?!\/)/i, 'https://'));
}

export function githubPath(file: GitHubFile) {
  return '/gh/' + file.url.slice('https://'.length);
}

export function githubFile(input: string): GitHubFile | undefined {
  // Inspect the original path before URL normalization can remove dot
  // segments or turn backslashes into separators. Never forward the query.
  const match =
    /^(?:https:\/\/)?(github\.com|raw\.githubusercontent\.com)\/([\w-]+)\/([\w.-]+)\/([^\s?#]+)(?:[?#]\S*)?$/i.exec(
      input.trim()
    );
  if (!match) return;
  const [, host, owner, repo, tail] = match;
  if (!owner || !repo || !tail || repo === '.' || repo === '..') return;
  const path = tail.split('/');
  if (host?.toLowerCase() === 'github.com') {
    const action = path.shift();
    if (action !== 'blob' && action !== 'raw') return;
  }
  // The raw endpoint resolves where a branch containing slashes ends and
  // the file path begins. Keep the two together.
  const ref = path.shift();
  if (!ref || !path.length) return;
  try {
    const parts = [...ref.split(/%2f/i), ...path].map(decodeURIComponent);
    if (
      parts.some(
        (part) =>
          !part || part === '.' || part === '..' || /[\\/\p{Cc}]/u.test(part)
      )
    )
      return;
    const name = parts.at(-1);
    if (!name || !markdownFile(name)) return;
    const suffix = parts.map(encodeURIComponent).join('/');
    const blob = suffix.replace(/^refs\/(?:heads|tags)\/(?=.+\/)/, '');
    return {
      url: `https://github.com/${owner}/${repo}/blob/${blob}`,
      rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${suffix}`,
      name,
    };
  } catch {
    // Malformed percent encoding.
    return;
  }
}

const maxBytes = 2 * 1024 * 1024;
class GitHubError extends Error {}

async function readSource(response: Response, signal: AbortSignal) {
  if (response.status !== 200 || !response.body) {
    void response.body?.cancel().catch(() => {});
    if ([401, 403, 404].includes(response.status))
      throw new GitHubError(githubErrors.missing);
    if (response.status === 429) throw new GitHubError(githubErrors.limit);
    throw new GitHubError(githubErrors.unavailable);
  }
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel);
  try {
    if (
      /^(?:text\/html|application\/(?:json|xhtml\+xml))\b/i.test(
        response.headers.get('content-type') ?? ''
      )
    )
      throw new GitHubError(githubErrors.invalid);
    if (Number(response.headers.get('content-length')) > maxBytes)
      throw new GitHubError(githubErrors.tooLarge);
    // Content-Length may be missing or describe the compressed response.
    let remaining = maxBytes;
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (!done) {
        remaining -= value.byteLength;
        if (remaining < 0) throw new GitHubError(githubErrors.tooLarge);
      }
      try {
        text += decoder.decode(value, { stream: !done });
      } catch {
        throw new GitHubError(githubErrors.invalid);
      }
      if (done) return text;
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

export async function readGitHubFile(
  file: GitHubFile,
  signal: AbortSignal
): Promise<PageDocument> {
  signal.throwIfAborted();
  const checked = githubFile(file.rawUrl);
  if (
    !checked ||
    checked.url !== file.url ||
    checked.rawUrl !== file.rawUrl ||
    checked.name !== file.name
  )
    throw Error(githubErrors.invalidUrl);
  const timeout = AbortSignal.timeout(20_000);
  const request = AbortSignal.any([signal, timeout]);
  try {
    const response = await fetch(checked.rawUrl, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: request,
    });
    const text = await readSource(response, request);
    if (text.includes('\0')) throw new GitHubError(githubErrors.invalid);
    const doc = await readMarkdownFile(checked.name, text).catch(() => {
      throw new GitHubError(githubErrors.invalid);
    });
    signal.throwIfAborted();
    return { ...doc, githubUrl: checked.url };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof GitHubError) throw error;
    if (timeout.aborted) throw Error(githubErrors.timeout);
    throw Error(githubErrors.unavailable);
  }
}

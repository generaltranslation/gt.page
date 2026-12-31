import { UserError } from '../editor/locale.ts';
import { markdownFile } from './markdownAddress.ts';
import { readMarkdownFile } from './documents.ts';
import { githubErrors, integrationErrors } from './errors.ts';
import { readUtf8 } from './markdownSource.ts';
import type { PageDocument } from './storage.ts';

export type GitHubFile = { url: string; rawUrl: string; name: string };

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
    // Keep explicit tags distinct from writable branches with the same name.
    const blob = suffix.replace(/^refs\/heads\/(?=.+\/)/, '');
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

export class GitHubAccessError extends UserError {
  readonly status: 401 | 403 | 404;

  constructor(status: 401 | 403 | 404) {
    super(githubErrors.missing);
    this.name = 'GitHubAccessError';
    this.status = status;
  }
}

// GitHub also uses 403 for rate limits, which clear on their own.
function checkGitHubAccess({ status, headers }: Response) {
  if (
    status === 429 ||
    (status === 403 &&
      (headers.get('x-ratelimit-remaining') === '0' ||
        headers.has('retry-after')))
  )
    throw new UserError(githubErrors.limit);
  if (status === 401 || status === 403 || status === 404)
    throw new GitHubAccessError(status);
}

export async function githubApi(
  path: string,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted();
  const timeout = AbortSignal.timeout(20_000);
  const request = AbortSignal.any([signal, timeout]);
  try {
    // Public repositories can be renamed, so follow redirects.
    const response = await fetch('https://api.github.com' + path, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: request,
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
    });
    if (response.status === 200) return await response.json();
    void response.body?.cancel().catch(() => {});
    checkGitHubAccess(response);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof UserError) throw error;
    if (timeout.aborted) throw new UserError(githubErrors.timeout);
  }
  throw new UserError(githubErrors.unavailable);
}

async function readSource(response: Response, signal: AbortSignal) {
  if (response.status !== 200 || !response.body) {
    void response.body?.cancel().catch(() => {});
    checkGitHubAccess(response);
    throw new UserError(githubErrors.unavailable);
  }
  if (
    /^(?:text\/html|application\/(?:json|xhtml\+xml))\b/i.test(
      response.headers.get('content-type') ?? ''
    )
  ) {
    void response.body.cancel().catch(() => {});
    throw new UserError(integrationErrors.invalid);
  }
  return readUtf8(response, signal, true);
}

function checkedGitHubFile(file: GitHubFile) {
  const checked = githubFile(file.rawUrl);
  if (
    !checked ||
    checked.url !== file.url ||
    checked.rawUrl !== file.rawUrl ||
    checked.name !== file.name
  )
    throw new UserError(githubErrors.invalidUrl);
  return checked;
}

export async function parseGitHubFile(
  file: GitHubFile,
  text: string,
  signal: AbortSignal
): Promise<PageDocument> {
  signal.throwIfAborted();
  if (text.includes('\0')) throw new UserError(integrationErrors.invalid);
  const doc = await readMarkdownFile(
    file.name,
    text.replace(/^\uFEFF/, '')
  ).catch(() => {
    throw new UserError(integrationErrors.invalid);
  });
  signal.throwIfAborted();
  return { ...doc, githubUrl: file.url, githubSource: text };
}

export async function readGitHubFile(
  file: GitHubFile,
  signal: AbortSignal
): Promise<PageDocument> {
  signal.throwIfAborted();
  const checked = checkedGitHubFile(file);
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
    return await parseGitHubFile(checked, text, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof UserError) throw error;
    if (timeout.aborted) throw new UserError(githubErrors.timeout);
    throw new UserError(githubErrors.unavailable);
  }
}

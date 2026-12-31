import { formatErrors, UserError } from '../editor/locale.ts';
import { githubErrors, integrationErrors } from './errors.ts';
import { githubFile, parseGitHubFile } from './github.ts';
import type {
  GitHubErrorCode,
  GitHubRequests,
  GitHubResults,
  GitHubTarget as FileLocation,
} from './githubProtocol.ts';
import { githubAccountErrors } from './messages.en-US.ts';
import { findPage, repositoryPages } from './pageLinks.ts';
import { isDesktop } from './platform.ts';
import type { PageDocument } from './storage.ts';

export type GitHubTarget = FileLocation & GitHubResults['read'];
const problems = {
  ...formatErrors(githubAccountErrors),
  limit: githubErrors.limit,
};
export class GitHubAccountError extends UserError {
  readonly code: GitHubErrorCode;
  constructor(code: GitHubErrorCode) {
    super(problems[code]);
    this.code = code;
  }
}

export async function githubRequest<T extends keyof GitHubRequests>(
  input: GitHubRequests[T] & { action: T },
  signal?: AbortSignal
): Promise<GitHubResults[T]> {
  if (!isDesktop) throw new UserError(problems.disconnected);
  try {
    const response = await fetch('/github', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal,
      body: JSON.stringify(input),
    });
    const data = await response.json();
    if (response.ok) return data;
    if (typeof data?.error === 'string' && Object.hasOwn(problems, data.error))
      throw new GitHubAccountError(data.error);
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof GitHubAccountError) throw error;
  }
  throw new UserError(problems.unavailable);
}

function encode(path: string) {
  return path.split('/').map(encodeURIComponent).join('/');
}

export function githubAddress({ repo, branch, path }: FileLocation) {
  const file = githubFile(
    'https://github.com/' +
      repo +
      '/blob/' +
      encode(branch) +
      '/' +
      encode(path)
  );
  if (!file) throw new UserError(githubErrors.invalidUrl);
  return file;
}

// Slashes in branch names and file paths are indistinguishable in a blob URL.
// Only retry a missing ref. Never select a different ref on permission errors.
export async function readGitHubTarget(
  url: string,
  signal: AbortSignal
): Promise<GitHubTarget> {
  const file = githubFile(url);
  if (!file) throw new UserError(githubErrors.invalidUrl);
  const [, owner, name, , ...parts] = new URL(file.url).pathname
    .split('/')
    .map(decodeURIComponent);
  const repo = owner + '/' + name;
  for (let i = 1; i < parts.length && i <= 12; i++) {
    const branch = parts.slice(0, i).join('/');
    const path = parts.slice(i).join('/');
    try {
      const data = await githubRequest(
        { action: 'read', repo, branch, path },
        signal
      );
      return { repo, branch, path, ...data };
    } catch (error) {
      if (!(error instanceof GitHubAccountError && error.code === 'missing'))
        throw error;
    }
  }
  throw new UserError(problems.missing);
}

export async function accountDraft(
  target: GitHubTarget,
  signal: AbortSignal
): Promise<PageDocument> {
  const draft = await parseGitHubFile(
    githubAddress(target),
    target.text,
    signal
  );
  return { ...draft, githubAccess: 'private' };
}

export async function linkedGitHubFile(
  url: string,
  href: string,
  signal: AbortSignal
) {
  const { repo, branch, path } = await readGitHubTarget(url, signal);
  const { files } = await githubRequest(
    { action: 'files', repo, branch },
    signal
  );
  const next = findPage(repositoryPages(files), path, href);
  if (!next) throw new UserError(integrationErrors.page);
  return githubAddress({ repo, branch, path: next });
}

import type {
  GitHubErrorCode,
  GitHubResults,
} from '../../page/src/library/githubProtocol.ts';

export type GitHubWrite = {
  method: 'PUT' | 'POST' | 'PATCH';
  body: Record<string, unknown>;
};

export type GitHubCall = (
  path: string,
  update?: GitHubWrite
) => Promise<unknown>;

export type GitHubApi = (
  path: string,
  signal: AbortSignal,
  update?: GitHubWrite
) => Promise<unknown>;

export function responseLimit(path: string) {
  // A PR page can contain patches for many non-Markdown files.
  const listing =
    /^\/repos\/[^/]+\/[^/]+\/(git\/trees|pulls\/\d+\/files)(?:\/|\?|$)/.test(
      path
    );
  return (listing ? 8 : 2) * 1024 * 1024;
}

export type GitHubDevice = {
  canInstall?: boolean;
  start(signal: AbortSignal): Promise<GitHubResults['start']>;
  poll(signal: AbortSignal): Promise<{ ready: boolean }>;
  session: GitHubApi;
  close(): void;
};

export class GitHubError extends Error {
  readonly code: GitHubErrorCode;
  constructor(code: GitHubErrorCode) {
    super(code);
    this.code = code;
  }
}

export function httpFailure(status: number, limited = false): GitHubError {
  if (limited || status === 429) return new GitHubError('limit');
  if (status === 401) return new GitHubError('login');
  if (status === 403 || status === 451) return new GitHubError('denied');
  if (status === 404) return new GitHubError('missing');
  if (status === 409) return new GitHubError('conflict');
  if (status === 413) return new GitHubError('large');
  if (status === 422) return new GitHubError('invalid');
  return new GitHubError('unavailable');
}

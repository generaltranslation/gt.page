// Requests on the private desktop protocol only. All paths are decoded and
// relative to the repository. Tokens and arbitrary API paths never cross it.
export type GitHubRepo = { name: string; branch: string; private: boolean };
export type GitHubTarget = { repo: string; branch: string; path: string };
export type GitHubChange = { path: string; sha: string | null; text: string };
// The Contents API only includes base64 file data up to one MiB.
export const maxGitHubFileBytes = 1024 * 1024;
export const maxPushFiles = 50;
export const maxPushBytes = 4 * 1024 * 1024;
export const maxPullTitle = 256;
export const maxPullBody = 65_536;

export function validPullTitle(title: unknown): title is string {
  return (
    typeof title === 'string' &&
    title.length <= maxPullTitle &&
    !!title.trim() &&
    !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(title)
  );
}

export function isWritingBranch(login: string, branch: string) {
  const prefix = login + '/gt-page/';
  return (
    branch.startsWith(prefix) &&
    /^[a-z0-9-]+$/.test(branch.slice(prefix.length))
  );
}

export type GitHubRequests = {
  start: { action: 'start' };
  poll: { action: 'poll' };
  disconnect: { action: 'disconnect' };
  repo: { action: 'repo'; repo: string };
  repos: { action: 'repos'; page: number };
  branches: { action: 'branches'; repo: string; page: number };
  branch: { action: 'branch'; repo: string; branch: string };
  pull: { action: 'pull'; repo: string; number: number };
  createPull: {
    action: 'createPull';
    login: string;
    repo: string;
    branch: string;
    base: string;
    title: string;
    body: string;
    draft: boolean;
  };
  push: {
    action: 'push';
    login: string;
    repo: string;
    branch: string;
    // Only present when creating a new writing branch from this branch.
    base?: string;
    files: GitHubChange[];
    message: string;
  };
  files: { action: 'files'; repo: string; branch: string };
  read: { action: 'read' } & GitHubTarget;
  commit: {
    action: 'commit';
    sha: string;
    text: string;
    message: string;
  } & GitHubTarget;
};

export type GitHubResults = {
  start: { code: string; interval: number };
  poll: { login?: string };
  disconnect: Record<string, never>;
  repo: GitHubRepo;
  repos: { repos: GitHubRepo[]; more: boolean; canInstall?: boolean };
  branches: { branches: string[]; more: boolean };
  branch: { sha: string };
  pull: { repo: string; branch: string; title: string; files: string[] };
  createPull: { number: number; url: string; title: string };
  push: { commit: string };
  files: { files: string[] };
  read: { text: string; sha: string };
  commit: { sha: string; commit: string };
};

export type GitHubErrorCode =
  | 'expired'
  | 'setup'
  | 'login'
  | 'disconnected'
  | 'denied'
  | 'missing'
  | 'conflict'
  | 'limit'
  | 'large'
  | 'invalid'
  | 'unavailable'
  | 'cancelled';

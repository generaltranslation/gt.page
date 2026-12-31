import type { GitHubEdit } from './githubSync.ts';
import { formatErrors, UserError } from '../editor/locale.ts';
import { isWritingBranch, type GitHubRepo } from './githubProtocol.ts';
import { markdownFile } from './markdownAddress.ts';
import { gitSyncErrors } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';

export const syncErrors = formatErrors(gitSyncErrors);
type Interval = 0 | 1 | 5 | 15;
export type GitHubWorkspace = {
  login: string;
  source: GitHubRepo;
  repo: string;
  branch: string;
  // Only set while the new branch still needs to be created.
  base?: string;
  pull?: { repo: string; number: number; title: string };
  // Imported repositories keep the whole file tree after opening a PR.
  project?: true;
  published?: number;
  interval: Interval;
};
export type GitHubChoice =
  | { kind: 'new' | 'existing'; branch: string; interval: Interval }
  | { kind: 'pull'; value: string };
export type GitHubBinding = Omit<GitHubWorkspace, 'interval'> & {
  path: string;
};

export function generatedBranch(login: string) {
  return (
    login + '/gt-page/' + crypto.randomUUID().replaceAll('-', '').slice(0, 12)
  );
}

export function pullNumber(repo: string, input: string) {
  const value = input.trim();
  const url =
    /^https:\/\/github\.com\/([\w-]+\/[\w.-]+)\/pull\/(\d+)(?:\/files)?\/?(?:[?#].*)?$/i.exec(
      value
    );
  const digits =
    url?.[1]?.toLowerCase() === repo.toLowerCase()
      ? url[2]
      : /^#?(\d+)$/.exec(value)?.[1];
  const number = Number(digits);
  if (!Number.isSafeInteger(number) || number < 1)
    throw new UserError(syncErrors.pull);
  return number;
}

function validRepo(name: unknown): name is string {
  return typeof name === 'string' && /^[\w-]+\/[\w.-]+$/.test(name);
}

function validWorkspace(
  login: string,
  value: unknown
): value is GitHubWorkspace {
  if (!value || typeof value !== 'object') return false;
  const w = value as Omit<Partial<GitHubWorkspace>, 'pull'> & {
    pull?: GitHubWorkspace['pull'] | null;
  };
  const { source, repo, branch, pull, base, interval } = w;
  if (
    w.login !== login ||
    !source ||
    !validRepo(source.name) ||
    typeof source.private !== 'boolean' ||
    typeof source.branch !== 'string' ||
    !source.branch ||
    !validRepo(repo) ||
    typeof branch !== 'string' ||
    !branch ||
    (interval !== 0 && interval !== 1 && interval !== 5 && interval !== 15)
  )
    return false;
  if (w.project !== undefined || w.published !== undefined) {
    if (
      w.project !== true ||
      pull !== undefined ||
      !isWritingBranch(login, branch) ||
      interval !== 0 ||
      (w.published !== undefined &&
        (!Number.isSafeInteger(w.published) ||
          w.published < 1 ||
          base !== undefined))
    )
      return false;
  }
  if (pull !== undefined) {
    return (
      !!pull &&
      pull.repo === source.name &&
      Number.isSafeInteger(pull.number) &&
      pull.number > 0 &&
      typeof pull.title === 'string' &&
      interval === 0 &&
      base === undefined
    );
  }
  return (
    repo === source.name &&
    (base === undefined ||
      (base === source.branch && isWritingBranch(login, branch)))
  );
}

const key = (login: string) => 'gt-page-github-' + login;
const projectKey = (login: string) => key(login) + '/projects';
export function projectsFor(login: string): GitHubWorkspace[] {
  try {
    const saved: unknown = JSON.parse(
      localStorage.getItem(projectKey(login)) ?? '[]'
    );
    if (Array.isArray(saved))
      return saved.filter(
        (entry) => validWorkspace(login, entry) && entry.project
      );
  } catch {
    // Corrupt preferences cannot authorize a repository or a push.
  }
  return [];
}

export function importProject(
  login: string,
  source: GitHubRepo,
  fresh = false
): GitHubWorkspace {
  if (!fresh) {
    const saved = projectsFor(login).find(
      (entry) =>
        entry.repo === source.name && entry.source.branch === source.branch
    );
    if (saved) return { ...saved, source };
  }
  return {
    login,
    source,
    repo: source.name,
    branch: generatedBranch(login),
    base: source.branch,
    interval: 0,
    project: true,
  };
}

export function loadWorkspace(login: string) {
  try {
    const data: unknown = JSON.parse(
      localStorage.getItem(key(login)) ?? 'null'
    );
    if (validWorkspace(login, data)) return data;
  } catch {
    // An unreadable setting never enables automatic writes.
  }
}
export function saveWorkspace(workspace: GitHubWorkspace) {
  if (!validWorkspace(workspace.login, workspace))
    throw new UserError(syncErrors.target);
  try {
    if (workspace.project) {
      const others = projectsFor(workspace.login).filter(
        (item) => item.repo !== workspace.repo
      );
      localStorage.setItem(
        projectKey(workspace.login),
        JSON.stringify([workspace, ...others].slice(0, 20))
      );
    }
    localStorage.setItem(key(workspace.login), JSON.stringify(workspace));
  } catch {
    throw new UserError(syncErrors.storage);
  }
}

// A PR draft stays manual even if someone later enables automatic pushes on
// the very same head branch. Pasted URLs and ordinary local drafts never opt in.
export function belongsTo(doc: PageDocument, w?: GitHubWorkspace) {
  const target = doc.githubTarget;
  if (
    !w ||
    !target ||
    typeof target.path !== 'string' ||
    !markdownFile(target.path)
  )
    return false;

  return (
    target.login === w.login &&
    target.project === w.project &&
    target.repo === w.repo &&
    target.branch === w.branch &&
    target.pull?.number === w.pull?.number &&
    target.pull?.repo === w.pull?.repo
  );
}

export function newPath(value: string) {
  const path = value.trim();
  if (
    !path ||
    path.length > 4096 ||
    /[\\\p{Cc}]/u.test(path) ||
    path
      .split('/')
      .some(
        (part) =>
          !part ||
          part === '.' ||
          part === '..' ||
          part.toLowerCase() === '.git'
      ) ||
    (!markdownFile(path) && path.split('/').at(-1)?.includes('.'))
  )
    throw new UserError(syncErrors.path);
  return markdownFile(path) ? path : path + '.md';
}

export function afterPush(doc: PageDocument, edit: GitHubEdit): PageDocument {
  return {
    ...doc,
    githubSource: edit.text,
    githubTarget:
      doc.githubTarget && edit.original !== edit.text
        ? { ...doc.githubTarget, base: undefined }
        : doc.githubTarget,
    githubDirty: doc.content !== edit.content,
  };
}

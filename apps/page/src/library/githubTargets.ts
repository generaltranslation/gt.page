import { UserError } from '../editor/locale.ts';
import {
  githubAddress,
  githubRequest,
  GitHubAccountError,
} from './githubAccount.ts';
import { isWritingBranch, type GitHubRepo } from './githubProtocol.ts';
import {
  pullNumber,
  projectsFor,
  syncErrors,
  type GitHubBinding,
  type GitHubWorkspace,
  type GitHubChoice,
} from './githubWorkspace.ts';
import type { PageDocument } from './storage.ts';

export async function resolveWorkspace(
  login: string,
  source: GitHubRepo,
  choice: GitHubChoice,
  request = githubRequest
): Promise<GitHubWorkspace> {
  const repo = source.name;
  if (choice.kind === 'pull') {
    const number = pullNumber(repo, choice.value);
    const head = await request({ action: 'pull', repo, number });
    return {
      login,
      source,
      repo: head.repo,
      branch: head.branch,
      pull: { repo, number, title: head.title },
      interval: 0,
    };
  }
  const { branch, interval } = choice;
  if (choice.kind === 'new') {
    if (!isWritingBranch(login, branch)) throw new UserError(syncErrors.target);
    return { login, source, repo, branch, base: source.branch, interval };
  }
  await request({ action: 'branch', repo, branch });
  return { login, source, repo, branch, interval };
}

export async function checkedPull(
  workspace: GitHubWorkspace,
  signal?: AbortSignal,
  request = githubRequest
) {
  const number = workspace.pull?.number ?? workspace.published;
  if (!number) throw new UserError(syncErrors.pull);
  const head = await request(
    { action: 'pull', repo: workspace.source.name, number },
    signal
  );
  if (head.branch !== workspace.branch || head.repo !== workspace.repo)
    throw new UserError(syncErrors.target);
  return head;
}

export function attachTarget(
  doc: PageDocument,
  w: GitHubWorkspace,
  path: string
): PageDocument {
  const { repo, branch, base, pull, login, source } = w;
  const githubTarget: GitHubBinding = {
    repo,
    branch,
    base,
    pull,
    login,
    source,
    ...(w.project && { project: true }),
    path,
  };
  return {
    ...doc,
    githubTarget,
    githubAccess: 'private',
    githubUrl: githubAddress(githubTarget).url,
  };
}

// The account list omits public repositories where the user isn't a member.
export async function lookupTarget(
  login: string,
  input: string,
  request = githubRequest
) {
  const value = input.trim();
  const match =
    /^(?:https:\/\/github\.com\/)?([\w-]+\/[\w.-]+)(\/pull\/\d+(?:\/files)?)?\/?(?:[?#].*)?$/i.exec(
      value
    );
  const repo = match?.[1];
  if (!repo || (match[2] && !value.startsWith('https://')))
    throw new UserError(syncErrors.repo);
  const source = await request({ action: 'repo', repo });
  if (!match[2]) return source;
  return resolveWorkspace(login, source, { kind: 'pull', value }, request);
}

// An inactive draft remembers even a not-yet-created branch. Reconnecting
// never silently re-enables an old automatic schedule.
export async function resumeTarget(
  login: string,
  target: GitHubBinding,
  request = githubRequest
): Promise<GitHubWorkspace> {
  const { source, repo, branch, pull, base } = target;
  if (target.login !== login) throw new UserError(syncErrors.account);
  const workspace: GitHubWorkspace = {
    login,
    source,
    repo,
    branch,
    pull,
    interval: 0,
  };
  if (target.project && !pull && isWritingBranch(login, branch)) {
    workspace.project = true;
    workspace.published = projectsFor(login).find(
      (item) => item.repo === repo && item.branch === branch
    )?.published;
  }
  if (pull) {
    await checkedPull(workspace, undefined, request);
    return workspace;
  }
  try {
    await request({ action: 'branch', repo, branch });
    return workspace;
  } catch (error) {
    if (
      base &&
      isWritingBranch(login, branch) &&
      error instanceof GitHubAccountError &&
      error.code === 'missing'
    )
      return { ...workspace, base };
    throw error;
  }
}

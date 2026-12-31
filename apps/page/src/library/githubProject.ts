import { UserError } from '../editor/locale.ts';
import { integrationErrors } from './errors.ts';
import { accountDraft, githubRequest } from './githubAccount.ts';
import { attachTarget } from './githubTargets.ts';
import {
  belongsTo,
  syncErrors,
  type GitHubWorkspace,
} from './githubWorkspace.ts';
import { findPage, repositoryPages } from './pageLinks.ts';
import type { PageDocument } from './storage.ts';

export async function projectFiles(
  workspace: GitHubWorkspace,
  signal: AbortSignal,
  request = githubRequest
) {
  if (!workspace.project) throw new UserError(syncErrors.target);
  const { repo, branch, base } = workspace;
  const { files } = await request(
    { action: 'files', repo, branch: base ?? branch },
    signal
  );
  signal.throwIfAborted();
  return files;
}

// The tree is a path index. Only opening a file creates an editor document.
// Keep local edits and their original baseline even when a fresh index arrives.
export async function projectFile(
  workspace: GitHubWorkspace,
  drafts: readonly PageDocument[],
  path: string,
  signal: AbortSignal,
  request = githubRequest
) {
  if (!workspace.project) throw new UserError(syncErrors.target);
  signal.throwIfAborted();
  const saved = drafts.find(
    (doc) => doc.githubTarget?.path === path && belongsTo(doc, workspace)
  );
  if (saved) return { kind: 'resume' as const, id: saved.id };
  const { repo, branch, base } = workspace;
  const file = await request(
    { action: 'read', repo, branch: base ?? branch, path },
    signal
  );
  const doc = await accountDraft({ repo, branch, path, ...file }, signal);
  signal.throwIfAborted();
  return { kind: 'draft' as const, doc: attachTarget(doc, workspace, path) };
}

export async function followProjectLink(
  workspace: GitHubWorkspace,
  paths: readonly string[] | undefined,
  draft: PageDocument,
  href: string,
  drafts: readonly PageDocument[],
  signal: AbortSignal,
  request = githubRequest
) {
  if (!draft.githubTarget || !belongsTo(draft, workspace))
    throw new UserError(syncErrors.target);
  const files = paths ?? (await projectFiles(workspace, signal, request));
  const local = drafts.flatMap((doc) =>
    doc.githubTarget && belongsTo(doc, workspace) ? [doc.githubTarget.path] : []
  );
  const path = findPage(
    repositoryPages([...new Set([...files, ...local])]),
    draft.githubTarget.path,
    href
  );
  if (!path) throw new UserError(integrationErrors.page);
  return projectFile(workspace, drafts, path, signal, request);
}

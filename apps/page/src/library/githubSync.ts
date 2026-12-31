import { checkedPull } from './githubTargets.ts';
import { formatMessage, UserError } from '../editor/locale.ts';
import { githubRequest, GitHubAccountError } from './githubAccount.ts';
import { githubText } from './githubChanges.ts';
import {
  maxGitHubFileBytes,
  maxPushBytes,
  maxPushFiles,
  type GitHubChange,
} from './githubProtocol.ts';
import {
  belongsTo,
  syncErrors,
  type GitHubWorkspace,
} from './githubWorkspace.ts';
import type { PageDocument } from './storage.ts';

export type GitHubEdit = {
  id: string;
  path: string;
  original?: string;
  text: string;
  // Keep the immutable editor snapshot to distinguish typing during a push.
  content?: PageDocument['content'];
};

export async function editsFor(
  workspace: GitHubWorkspace,
  docs: readonly PageDocument[],
  unchanged?: GitHubEdit[]
) {
  const edits: GitHubEdit[] = [];
  let bytes = 0;
  for (const doc of docs) {
    if (!doc.githubDirty || !doc.githubTarget || !belongsTo(doc, workspace))
      continue;
    const { path } = doc.githubTarget;
    const original = doc.githubSource;
    const text = await githubText(doc, path, original);
    const edit = { id: doc.id, path, original, text, content: doc.content };
    if (text === original) {
      unchanged?.push(edit);
      continue;
    }
    const length = new TextEncoder().encode(text).length;
    if (
      length > maxGitHubFileBytes ||
      (bytes += length) > maxPushBytes ||
      edits.length >= maxPushFiles
    )
      throw new UserError(syncErrors.tooLarge);
    if (edits.some((edit) => edit.path === path))
      throw new UserError(syncErrors.duplicate);
    edits.push(edit);
  }
  return edits;
}

export async function pushEdits(
  workspace: GitHubWorkspace,
  edits: readonly GitHubEdit[],
  message: string,
  automatic: boolean,
  signal: AbortSignal,
  request = githubRequest
) {
  const { login, repo, branch, base, pull, interval } = workspace;
  if (!edits.length || (automatic && (pull || workspace.project || !interval)))
    throw new UserError(syncErrors.target);
  if (pull || workspace.published)
    await checkedPull(workspace, signal, request);
  const files: GitHubChange[] = [];
  for (const { path, original, text } of edits) {
    signal.throwIfAborted();
    let current;
    try {
      current = await request(
        { action: 'read', repo, branch: base ?? branch, path },
        signal
      );
    } catch (error) {
      if (!(error instanceof GitHubAccountError && error.code === 'missing'))
        throw error;
    }
    // If a previous push lost its response, never repeat a write that
    // already landed. For new branches the base is not the destination.
    if (!base && current?.text === text) continue;
    if (current?.text !== original)
      throw new UserError(formatMessage(syncErrors.changed, { path }));
    files.push({ path, sha: current?.sha ?? null, text });
  }
  signal.throwIfAborted();
  if (!files.length) return '';
  return (
    await request(
      { action: 'push', login, repo, branch, base, files, message },
      signal
    )
  ).commit;
}

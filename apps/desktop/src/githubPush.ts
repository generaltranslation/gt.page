import { createHash } from 'node:crypto';
import { markdownFile } from '../../page/src/library/markdownAddress.ts';
import {
  type GitHubChange,
  isWritingBranch,
  maxGitHubFileBytes,
  maxPushBytes,
  maxPushFiles,
} from '../../page/src/library/githubProtocol.ts';
import { GitHubError, type GitHubCall } from './githubApi.ts';
import {
  contents,
  encodePath,
  hash,
  record,
  ref,
  validMessage,
  validPath,
  validText,
} from './githubData.ts';

function objectSha(data: unknown) {
  const { sha } = record(data);
  if (!hash(sha)) throw new GitHubError('unavailable');
  return sha;
}

function refSha(data: unknown, branch: string) {
  const reference = record(data);
  if (
    reference.ref !== 'refs/heads/' + branch ||
    record(reference.object).type !== 'commit'
  )
    throw new GitHubError('unavailable');
  return objectSha(reference.object);
}

// This is an exact heads ref, never a prefix match, a tag or an arbitrary commit.
export async function branchSha(
  call: GitHubCall,
  repo: string,
  branch: string
) {
  const data = await call(repo + '/git/ref/heads/' + encodePath(branch));
  return refSha(data, branch);
}

async function existingBranch(call: GitHubCall, repo: string, branch: string) {
  try {
    return await branchSha(call, repo, branch);
  } catch (error) {
    if (!(error instanceof GitHubError && error.code === 'missing'))
      throw error;
  }
}

function changes(data: unknown): GitHubChange[] {
  if (!Array.isArray(data) || !data.length) throw new GitHubError('invalid');
  if (data.length > maxPushFiles) throw new GitHubError('large');
  const paths = new Set<string>();
  let bytes = 0;
  return data.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new GitHubError('invalid');
    const { path, sha, text } = record(entry);
    if (
      !validPath(path) ||
      !markdownFile(path) ||
      (sha !== null && !hash(sha)) ||
      !validText(text)
    )
      throw new GitHubError('invalid');
    // Git can replace a directory with a blob. Never submit overlapping paths.
    for (const other of paths)
      if (
        other === path ||
        other.startsWith(path + '/') ||
        path.startsWith(other + '/')
      )
        throw new GitHubError('invalid');
    paths.add(path);
    const size = Buffer.byteLength(text);
    if (size > maxGitHubFileBytes || (bytes += size) > maxPushBytes)
      throw new GitHubError('large');
    return { path, sha, text };
  });
}

type Entry = { mode: string; sha: string; type: string };

// Look up only the directories that contain our files, even in a large monorepo.
// Traversing the immutable tree also detects links and file/directory collisions
// that would look like "not found" from the Contents API.
function lookup(call: GitHubCall, repo: string, root: string) {
  const cache = new Map<string, Map<string, Entry>>();
  async function list(sha: string) {
    const saved = cache.get(sha);
    if (saved) return saved;
    if (cache.size >= 200) throw new GitHubError('large');
    const data = record(await call(repo + '/git/trees/' + sha));
    if (data.truncated) throw new GitHubError('large');
    if (
      data.sha !== sha ||
      !Array.isArray(data.tree) ||
      data.truncated !== false
    )
      throw new GitHubError('unavailable');
    const entries = new Map<string, Entry>();
    for (const item of data.tree) {
      const { path, mode, type, sha } = record(item);
      if (
        typeof path !== 'string' ||
        typeof mode !== 'string' ||
        typeof type !== 'string' ||
        !hash(sha)
      )
        throw new GitHubError('unavailable');
      entries.set(path, { mode, type, sha });
    }
    cache.set(sha, entries);
    return entries;
  }
  return async (file: GitHubChange) => {
    let tree = root;
    const parts = file.path.split('/');
    for (const [index, part] of parts.entries()) {
      const entry = (await list(tree)).get(part);
      if (!entry) {
        if (file.sha !== null) throw new GitHubError('conflict');
        return '100644';
      }
      if (index === parts.length - 1) {
        if (
          entry.type !== 'blob' ||
          (entry.mode !== '100644' && entry.mode !== '100755') ||
          entry.sha !== file.sha
        )
          throw new GitHubError('conflict');
        return entry.mode;
      }
      if (entry.type !== 'tree') throw new GitHubError('conflict');
      tree = entry.sha;
    }
    throw new GitHubError('invalid');
  };
}

export async function push(
  call: GitHubCall,
  repo: string,
  branch: string,
  input: Record<string, unknown>,
  login: string,
  revisions: Map<string, string>
) {
  const { message, base } = input;
  if (input.login !== login || !validMessage(message))
    throw new GitHubError('invalid');
  if (
    base !== undefined &&
    (!ref(base) || !isWritingBranch(login, branch) || branch === base)
  )
    throw new GitHubError('invalid');
  const files = changes(input.files);
  const from = base ?? branch;
  for (const file of files) {
    if (file.sha && revisions.get(contents(repo, file.path, from)) !== file.sha)
      throw new GitHubError('conflict');
  }
  function complete(commit: string) {
    for (const { path } of files)
      revisions.delete(contents(repo, path, branch));
    return { commit };
  }
  // Keep the attempted commit alongside this session's file revisions. A
  // retry must match the entire reviewed batch without retaining draft text.
  const attempt =
    base &&
    'push:' +
      createHash('sha256')
        .update(
          JSON.stringify([repo, login, branch, base, message.trim(), files])
        )
        .digest('hex');
  if (attempt) {
    // Never reuse a generated name from another workspace. POST /git/refs
    // enforces the same precondition if it is created during the push.
    const current = await existingBranch(call, repo, branch);
    if (current) {
      if (revisions.get(attempt) === current) return complete(current);
      throw new GitHubError('conflict');
    }
  }
  const parent = await branchSha(call, repo, from);
  const snapshot = record(await call(repo + '/git/commits/' + parent));
  if (snapshot.sha !== parent) throw new GitHubError('unavailable');
  const root = objectSha(snapshot.tree);
  const mode = lookup(call, repo, root);
  const tree = [];
  for (const file of files)
    tree.push({
      path: file.path,
      type: 'blob',
      mode: await mode(file),
      content: file.text,
    });
  const updated = objectSha(
    await call(repo + '/git/trees', {
      method: 'POST',
      body: { base_tree: root, tree },
    })
  );
  if (updated === root) throw new GitHubError('conflict');
  const commit = objectSha(
    await call(repo + '/git/commits', {
      method: 'POST',
      body: { message: message.trim(), tree: updated, parents: [parent] },
    })
  );
  if (attempt) revisions.set(attempt, commit);
  // The only visible operation. A concurrent push cannot be overwritten.
  try {
    const result = base
      ? await call(repo + '/git/refs', {
          method: 'POST',
          body: { ref: 'refs/heads/' + branch, sha: commit },
        })
      : await call(repo + '/git/refs/heads/' + encodePath(branch), {
          method: 'PATCH',
          body: { sha: commit, force: false },
        });
    if (refSha(result, branch) !== commit) throw new GitHubError('unavailable');
  } catch (error) {
    // GitHub may have created the branch before the connection failed. Read
    // back the exact ref once and never replay the write automatically.
    if (
      base &&
      (!(error instanceof GitHubError) || error.code === 'unavailable') &&
      !(error instanceof Error && error.name === 'AbortError')
    ) {
      const current = await existingBranch(call, repo, branch);
      if (current === commit) return complete(commit);
      if (current) throw new GitHubError('conflict');
    }
    // GitHub can signal a non-fast-forward or an occupied name with HTTP 422.
    if (error instanceof GitHubError && error.code === 'invalid')
      throw new GitHubError('conflict');
    throw error;
  }
  return complete(commit);
}

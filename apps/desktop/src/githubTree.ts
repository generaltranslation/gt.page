import { markdownFile } from '../../page/src/library/markdownAddress.ts';
import { GitHubError, type GitHubCall } from './githubApi.ts';
import { hash, record, validPath } from './githubData.ts';

type Listing = {
  files: string[];
  directories: { path: string; sha: string }[];
};

// GitHub can truncate a recursive tree. Discard it and split just that tree
// into smaller requests, pinned to its SHA even if the branch moves.
async function list(
  call: GitHubCall,
  root: string,
  branch: string,
  sha?: string
): Promise<Listing> {
  let data;
  try {
    data = record(await call(root + (sha ?? branch) + '?recursive=1'));
  } catch (error) {
    // A large JSON response can also exceed the API response size limit.
    if (!(error instanceof GitHubError && error.code === 'large')) throw error;
  }
  if (data && sha && data.sha !== sha) throw new GitHubError('unavailable');
  const split = !data || data.truncated === true;
  if (split) {
    if (data) {
      if (!hash(data.sha)) throw new GitHubError('large');
      sha = data.sha;
    }
    data = record(await call(root + (sha ?? branch)));
    if (data.truncated) throw new GitHubError('large');
    if (!hash(data.sha) || (sha && data.sha !== sha))
      throw new GitHubError('unavailable');
  }
  if (
    !data ||
    !Array.isArray(data.tree) ||
    (data.truncated !== undefined && data.truncated !== false)
  )
    throw new GitHubError('unavailable');
  const listing: Listing = { files: [], directories: [] };
  for (const entry of data.tree) {
    const { type, mode, path, sha } = record(entry);
    if (!validPath(path)) continue;
    if (split && path.includes('/')) throw new GitHubError('unavailable');
    if (split && type === 'tree') {
      if (mode !== '040000' || !hash(sha)) throw new GitHubError('unavailable');
      listing.directories.push({ path, sha });
    } else if (
      type === 'blob' &&
      (mode === '100644' || mode === '100755') &&
      markdownFile(path)
    )
      listing.files.push(path);
  }
  return listing;
}

export async function markdownPaths(
  call: GitHubCall,
  repo: string,
  branch: string
) {
  const root = repo + '/git/trees/';
  const ref = encodeURIComponent(branch);
  const cache = new Map<string, Listing>();
  const ancestors = new Set<string>();
  const files: string[] = [];
  let remaining = 32 * 1024 * 1024;
  function count(path: string) {
    remaining -= Buffer.byteLength(path);
    if (remaining < 0) throw new GitHubError('large');
  }
  // Limit requests and the expanded index separately. Identical directories
  // share a Git tree, but each occurrence needs its own path in the workspace.
  async function visit(prefix: string, sha?: string) {
    if (sha && ancestors.has(sha)) throw new GitHubError('unavailable');
    let listing = sha ? cache.get(sha) : undefined;
    if (!listing) {
      if (cache.size >= 512) throw new GitHubError('large');
      listing = await list(call, root, ref, sha);
      if (sha) cache.set(sha, listing);
    }
    for (const path of listing.files) {
      const full = prefix + path;
      if (prefix && !validPath(full)) continue;
      count(full);
      if (files.length >= 250_000) throw new GitHubError('large');
      files.push(full);
    }
    // Serialize requests to avoid secondary rate limits. The authenticated
    // transport checks cancellation and the active account at each call.
    if (sha) ancestors.add(sha);
    for (const directory of listing.directories) {
      const folder = prefix + directory.path;
      if (!validPath(folder)) continue;
      count(folder);
      await visit(folder + '/', directory.sha);
    }
    if (sha) ancestors.delete(sha);
  }
  await visit('');
  return { files };
}

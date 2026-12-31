import {
  isWritingBranch,
  maxPullBody,
  validPullTitle,
  type GitHubResults,
} from '../../page/src/library/githubProtocol.ts';
import { GitHubError, type GitHubCall } from './githubApi.ts';
import { positive, record, ref, validText } from './githubData.ts';

export async function createPull(
  call: GitHubCall,
  repo: string,
  branch: string,
  login: string,
  input: Record<string, unknown>
): Promise<GitHubResults['createPull']> {
  const { base, title, body, draft } = input;
  if (
    input.login !== login ||
    !isWritingBranch(login, branch) ||
    !ref(base) ||
    branch === base ||
    !validPullTitle(title) ||
    !validText(body) ||
    body.length > maxPullBody ||
    typeof draft !== 'boolean'
  )
    throw new GitHubError('invalid');

  // A saved workspace can outlive a transfer or a change of default branch.
  const endpoint = '/repos/' + repo;
  const info = record(await call(endpoint));
  if (info.full_name !== repo || info.default_branch !== base)
    throw new GitHubError('conflict');

  const pulls = endpoint + '/pulls';
  const query = new URLSearchParams({
    state: 'open',
    head: repo.split('/')[0] + ':' + branch,
    base,
  });
  function matches(data: unknown, name: string) {
    const side = record(data);
    return side.ref === name && record(side.repo).full_name === repo;
  }
  const result = (data: unknown) => {
    const { number, title, state, head, base: target } = record(data);
    if (
      !positive(number) ||
      !validText(title) ||
      state !== 'open' ||
      !matches(head, branch) ||
      !matches(target, base)
    )
      throw new GitHubError('unavailable');
    return { number, title, url: `https://github.com/${repo}/pull/${number}` };
  };
  async function existing() {
    const data = await call(pulls + '?' + query);
    if (!Array.isArray(data)) throw new GitHubError('unavailable');
    return data.length ? result(data[0]) : undefined;
  }
  const found = await existing();
  if (found) return found;

  let created;
  try {
    created = await call(pulls, {
      method: 'POST',
      body: { head: branch, base, title: title.trim(), body, draft },
    });
  } catch (error) {
    // A concurrent request or lost response can leave the PR already open.
    // Reconcile with a read. Never replay a write automatically.
    if (
      (!(error instanceof GitHubError) ||
        ['invalid', 'conflict', 'unavailable'].includes(error.code)) &&
      !(error instanceof Error && error.name === 'AbortError')
    ) {
      const opened = await existing();
      if (opened) return opened;
    }
    throw error;
  }
  return result(created);
}

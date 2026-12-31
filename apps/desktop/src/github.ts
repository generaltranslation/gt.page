import { markdownFile } from '../../page/src/library/markdownAddress.ts';
import { appOrigin } from '../../page/src/library/platform.ts';
import { body, json } from '../../page/src/remix/local.server.ts';
import {
  type GitHubRepo,
  type GitHubResults,
  maxGitHubFileBytes,
  maxPushBytes,
} from '../../page/src/library/githubProtocol.ts';
import {
  GitHubError,
  type GitHubCall,
  type GitHubDevice,
  type GitHubWrite,
} from './githubApi.ts';
import { markdownPaths } from './githubTree.ts';
import { branchSha, push } from './githubPush.ts';
import { createPull } from './githubPull.ts';
import {
  contents,
  encodePath,
  hash,
  pageSize,
  positive,
  record,
  ref,
  repository,
  validMessage,
  validPath,
  validText,
} from './githubData.ts';

function branches(data: unknown): GitHubResults['branches'] {
  if (!Array.isArray(data)) throw new GitHubError('unavailable');
  const names = data.map((item) => record(item).name).filter(ref);
  return { branches: names, more: data.length === pageSize };
}

async function pullRequest(
  call: GitHubCall,
  url: string
): Promise<GitHubResults['pull']> {
  const { state, head, title, changed_files: count } = record(await call(url));
  if (state !== 'open' || !head || !record(head).repo)
    throw new GitHubError('missing');
  const { ref: branch, repo: fork } = record(head);
  const repo = record(fork).full_name;
  if (!repository(repo) || !ref(branch) || typeof title !== 'string')
    throw new GitHubError('unavailable');
  // GitHub only exposes the first 3,000 changed files. Never present a
  // partial list as though it contained all the Markdown in this PR.
  const limit = 3000;
  if (typeof count === 'number' && count > limit)
    throw new GitHubError('large');
  const files = new Set<string>();
  for (let page = 1; page <= limit / pageSize; page++) {
    const data = await call(`${url}/files?per_page=${pageSize}&page=${page}`);
    if (!Array.isArray(data)) throw new GitHubError('unavailable');
    for (const entry of data) {
      const { filename, status } = record(entry);
      if (status !== 'removed' && validPath(filename) && markdownFile(filename))
        files.add(filename);
    }
    if (data.length < pageSize || count === page * pageSize) break;
  }
  return { repo, branch, title, files: [...files] };
}

function repositoryInfo(data: unknown): GitHubRepo | undefined {
  const {
    full_name: name,
    default_branch: branch,
    private: hidden,
  } = record(data);
  if (repository(name) && ref(branch) && typeof hidden === 'boolean')
    return { name, branch, private: hidden };
}

function repositories(
  data: unknown,
  canInstall?: boolean
): GitHubResults['repos'] {
  if (!Array.isArray(data)) throw new GitHubError('unavailable');
  const repos: GitHubRepo[] = [];
  for (const entry of data) {
    const info = repositoryInfo(entry);
    if (info) repos.push(info);
  }
  return { repos, more: data.length === pageSize, canInstall };
}

function readFile(data: unknown, expectedPath: string): GitHubResults['read'] {
  const { type, sha, content, encoding, size, path } = record(data);
  if (
    type !== 'file' ||
    path !== expectedPath ||
    !hash(sha) ||
    typeof size !== 'number'
  )
    throw new GitHubError('invalid');
  if (size > maxGitHubFileBytes || encoding === 'none')
    throw new GitHubError('large');
  if (encoding !== 'base64' || typeof content !== 'string')
    throw new GitHubError('invalid');
  const encoded = content.replace(/[\r\n]/g, '');
  const bytes = Buffer.from(encoded, 'base64');
  if (
    bytes.length !== size ||
    bytes.includes(0) ||
    bytes.toString('base64') !== encoded
  )
    throw new GitHubError('invalid');
  try {
    // Keep a leading BOM in the baseline used for reviewing changes.
    const text = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    return { text, sha };
  } catch {
    throw new GitHubError('invalid');
  }
}

export function createGitHub(device: GitHubDevice) {
  let controller = new AbortController();
  let login: string | undefined;
  const revisions = new Map<string, string>();

  function close() {
    controller.abort();
    controller = new AbortController();
    login = undefined;
    revisions.clear();
    device.close();
  }

  async function perform(
    input: Record<string, unknown>,
    request: AbortSignal
  ): Promise<GitHubResults[keyof GitHubResults]> {
    const { action, page, repo, branch, path } = input;
    if (action === 'disconnect') {
      close();
      return {};
    }
    if (action === 'start') close();
    const signal = AbortSignal.any([request, controller.signal]);
    if (action === 'start') {
      const result = await device.start(signal);
      signal.throwIfAborted();
      return result;
    }
    if (action === 'poll') {
      if (login) throw new GitHubError('invalid');
      const { ready } = await device.poll(signal);
      signal.throwIfAborted();
      if (!ready) return {};
      const current = controller;
      try {
        const identity = record(await device.session('/user', signal));
        signal.throwIfAborted();
        if (
          typeof identity.login !== 'string' ||
          !/^[\w-]{1,100}$/.test(identity.login)
        )
          throw new GitHubError('login');
        login = identity.login;
        return { login };
      } catch (error) {
        // A device grant can arrive before the account lookup fails.
        if (current === controller) close();
        throw error;
      }
    }

    if (!login) throw new GitHubError('disconnected');
    async function call(endpoint: string, update?: GitHubWrite) {
      signal.throwIfAborted();
      const result = await device.session(endpoint, signal, update);
      signal.throwIfAborted();
      return result;
    }
    if (action === 'repos') {
      if (!positive(page)) throw new GitHubError('invalid');
      return repositories(
        await call(`/user/repos?sort=pushed&per_page=${pageSize}&page=${page}`),
        device.canInstall
      );
    }
    if (!repository(repo)) throw new GitHubError('invalid');
    const base = '/repos/' + repo;
    if (action === 'repo') {
      const info = repositoryInfo(await call(base));
      if (!info) throw new GitHubError('unavailable');
      // GitHub names are case-insensitive. Do not follow a transfer or rename
      // into a different repository when choosing a destination for edits.
      if (info.name.toLowerCase() !== repo.toLowerCase())
        throw new GitHubError('missing');
      return info;
    }
    if (action === 'branches') {
      if (!positive(page)) throw new GitHubError('invalid');
      return branches(
        await call(`${base}/branches?per_page=${pageSize}&page=${page}`)
      );
    }
    if (action === 'pull') {
      if (!positive(input.number)) throw new GitHubError('invalid');
      return pullRequest(call, base + '/pulls/' + input.number);
    }
    if (!ref(branch)) throw new GitHubError('invalid');
    if (action === 'branch')
      return { sha: await branchSha(call, base, branch) };
    if (action === 'createPull')
      return createPull(call, repo, branch, login, input);
    if (action === 'push')
      return push(call, base, branch, input, login, revisions);
    if (action === 'files') return markdownPaths(call, base, branch);

    if (!validPath(path) || !markdownFile(path))
      throw new GitHubError('invalid');
    const key = contents(base, path, branch);
    if (action === 'read') {
      const file = readFile(await call(key), path);
      revisions.set(key, file.sha);
      return file;
    }
    if (action !== 'commit') throw new GitHubError('invalid');
    const { sha, text, message } = input;
    if (!hash(sha) || !validText(text) || !validMessage(message))
      throw new GitHubError('invalid');
    if (Buffer.byteLength(text) > maxGitHubFileBytes)
      throw new GitHubError('large');
    // A write must name the exact file and revision read during this session.
    // GitHub also checks the SHA atomically when applying the update.
    if (revisions.get(key) !== sha) throw new GitHubError('conflict');
    const result = record(
      await call(base + '/contents/' + encodePath(path), {
        method: 'PUT',
        body: {
          branch,
          content: Buffer.from(text).toString('base64'),
          message: message.trim(),
          sha,
        },
      })
    );
    const updated = record(result.content).sha;
    const commit = record(result.commit).sha;
    if (!hash(updated) || !hash(commit)) throw new GitHubError('unavailable');
    revisions.set(key, updated);
    return { sha: updated, commit };
  }

  async function handle(request: Request) {
    if (
      request.method !== 'POST' ||
      request.url !== appOrigin + '/github' ||
      request.headers.get('content-type') !== 'application/json'
    )
      return json({ error: 'denied' }, 403);
    const lifetime = controller.signal;
    try {
      // JSON may encode one character as a six-byte escape.
      const input = await body(request, maxPushBytes * 6 + 1024 * 1024).catch(
        () => undefined
      );
      if (lifetime.aborted || request.signal.aborted)
        throw new GitHubError('cancelled');
      if (!input) throw new GitHubError('invalid');
      return json(await perform(input, request.signal));
    } catch (error) {
      if (
        request.signal.aborted ||
        (error instanceof Error && error.name === 'AbortError')
      )
        return json({ error: 'cancelled' }, 408);
      const code = error instanceof GitHubError ? error.code : 'unavailable';
      if (
        login &&
        controller.signal === lifetime &&
        (code === 'disconnected' || code === 'login' || code === 'expired')
      )
        close();
      return json({ error: code }, code === 'conflict' ? 409 : 400);
    }
  }

  return { handle, close };
}

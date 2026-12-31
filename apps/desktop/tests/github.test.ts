import assert from 'node:assert/strict';
import test from 'node:test';
import { companionOrigin } from '../../page/src/library/platform.ts';
import { client, grant, request } from './githubFixture.ts';
import { GitHubError } from '../src/githubApi.ts';

const login = 'test-writer';
const repo = 'example/manual';
const branch = 'work/edits';
const path = 'docs/Price #1.md';
const target = { repo, branch, path };
const sha = 'a'.repeat(40);
const updated = 'b'.repeat(40);
const commit = 'c'.repeat(40);
const read = { action: 'read', ...target };
const change = {
  action: 'commit',
  ...target,
  sha,
  text: '# Νέο\n',
  message: 'Update guide',
};
const source = '\uFEFF# Notes\r\n';
const file = {
  type: 'file',
  path,
  sha,
  size: Buffer.byteLength(source),
  encoding: 'base64',
  content: Buffer.from(source).toString('base64') + '\n',
};

test('browser sign-in is opt-in, lists private repositories and exposes only Markdown files', async () => {
  const requests: string[] = [];
  const github = client(async (endpoint) => {
    requests.push(endpoint);
    if (endpoint === '/user') return { login, email: 'private@example.org' };
    if (endpoint.startsWith('/user/repos?'))
      return Array.from({ length: 100 }, (_, i) => ({
        private: true,
        full_name: 'org/r' + i,
        default_branch: 'main',
        owner: { login },
      }));
    return {
      tree: [
        { type: 'blob', mode: '100644', path },
        { type: 'blob', mode: '100755', path: 'file.mdx' },
        { type: 'blob', mode: '100644', path: 'file.markdown' },
        { type: 'blob', mode: '120000', path: 'link.md' },
        { type: 'tree', mode: '040000', path: 'folder.md' },
        { type: 'blob', mode: '100644', path: '../outside.md' },
        { type: 'blob', mode: '100644', path: 'private.txt' },
      ],
    };
  });
  assert.equal(
    (
      await github.handle(
        request({ action: 'start' }, undefined, companionOrigin)
      )
    ).status,
    403
  );
  assert.deepEqual(await github.send({ action: 'start' }), grant);
  assert.deepEqual(await github.send({ action: 'connect' }), {
    error: 'disconnected',
  });
  assert.deepEqual(await github.send(read), { error: 'disconnected' });
  assert.deepEqual(requests, []);
  assert.deepEqual(await github.send({ action: 'poll' }), { login });
  const listing = await github.send({ action: 'repos', page: 2 });
  assert.equal(listing.more, true);
  assert.deepEqual(listing.repos[0], {
    name: 'org/r0',
    branch: 'main',
    private: true,
  });
  assert.equal(requests.at(-1), '/user/repos?sort=pushed&per_page=100&page=2');
  assert.deepEqual(await github.send({ action: 'files', repo, branch }), {
    files: [path, 'file.mdx', 'file.markdown'],
  });
  assert.equal(
    requests.at(-1),
    '/repos/example/manual/git/trees/work%2Fedits?recursive=1'
  );
});

test('a typed repository resolves only its own public metadata by owner and name', async () => {
  const calls: string[] = [];
  const metadata = {
    full_name: 'Example/Manual',
    default_branch: 'main',
    private: false,
    extra: 'hidden',
  };
  const { send, connect } = client(async (uri, _signal, update) => {
    assert.equal(update, undefined);
    if (uri === '/user') return { login };
    calls.push(uri);
    return metadata;
  });
  await connect();
  for (const name of [
    'https://github.com/' + repo,
    '../manual',
    repo + '/pulls/2',
    repo + '?ref=main',
    repo + '/..',
  ])
    assert.deepEqual(await send({ action: 'repo', repo: name }), {
      error: 'invalid',
    });
  assert.deepEqual(calls, []);
  const request = { action: 'repo', repo };
  assert.deepEqual(await send(request), {
    name: 'Example/Manual',
    branch: 'main',
    private: false,
  });
  assert.deepEqual(calls, ['/repos/' + repo]);
  metadata.full_name = 'transferred/Manual';
  assert.deepEqual(await send(request), { error: 'missing' });
  metadata.full_name = repo;
  metadata.default_branch = '../main';
  assert.deepEqual(await send(request), { error: 'unavailable' });
});

test('only an explicit commit can write the exact file, branch and blob SHA read in this connection', async () => {
  const writes: unknown[] = [];
  const endpoint = '/repos/example/manual/contents/docs/Price%20%231.md';
  const { send, connect } = client(async (uri, _signal, update) => {
    if (uri === '/user') return { login };
    if (!update) {
      assert.equal(uri, endpoint + '?ref=work%2Fedits');
      return file;
    }
    writes.push({ uri, update });
    return { content: { sha: updated }, commit: { sha: commit } };
  });
  await connect();
  assert.deepEqual(await send(change), { error: 'conflict' });
  assert.deepEqual(await send(read), { sha, text: source });
  for (const mismatch of [
    { sha: updated },
    { path: 'other.md' },
    { repo: 'other/repo' },
    { branch: 'main' },
  ])
    assert.deepEqual(await send({ ...change, ...mismatch }), {
      error: 'conflict',
    });
  assert.deepEqual(writes, []);
  assert.deepEqual(await send(change), { sha: updated, commit });
  assert.deepEqual(await send(change), { error: 'conflict' });
  await send({ action: 'disconnect' });
  await connect();
  assert.deepEqual(await send({ ...change, sha: updated }), {
    error: 'conflict',
  });
  assert.deepEqual(writes, [
    {
      uri: endpoint,
      update: {
        method: 'PUT',
        body: {
          branch,
          sha,
          content: Buffer.from(change.text).toString('base64'),
          message: change.message,
        },
      },
    },
  ]);
});

test('invalid requests stop before any GitHub access', async () => {
  let calls = 0;
  const { send, connect } = client(async () => {
    calls++;
    return { login };
  });
  await connect();
  for (const invalid of [
    { action: 'api', path: '/user' },
    { action: 'repos', page: 0 },
    { ...read, repo: '../other' },
    { ...read, repo: 'https://other.org' },
    { ...read, branch: 'x?ref=other' },
    { ...read, path: '../draft.md' },
    { ...read, path: 'images/photo.png' },
    { ...read, path: 'docs/\u0000.md' },
    { ...read, path: 'docs/\ud800.md' },
    { ...change, message: ' ' },
    { ...change, text: 'binary\0data' },
    { ...change, sha: undefined },
  ])
    assert.deepEqual(await send(invalid), { error: 'invalid' });
  assert.deepEqual(await send({ ...change, text: 'é'.repeat(524289) }), {
    error: 'large',
  });
  assert.equal(calls, 1);
});

test('malformed and oversized files never become writable baselines, and transport text stays private', async () => {
  let data: unknown;
  const { send, connect } = client(async (uri) => {
    if (uri === '/user') return { login };
    if (data instanceof Error) throw data;
    return data;
  });
  await connect();
  for (const entry of [
    { ...file, path: 'different.md' },
    { ...file, type: 'symlink' },
    { ...file, sha: 'malformed' },
    { ...file, content: 'AA==', size: 1 },
    { ...file, content: '/w==', size: 1 },
    { ...file, content: '', size: 1 },
  ]) {
    data = entry;
    assert.deepEqual(await send(read), { error: 'invalid' });
  }
  data = { ...file, size: 1048577 };
  assert.deepEqual(await send(read), { error: 'large' });
  data = { tree: [], truncated: true };
  assert.deepEqual(await send({ action: 'files', repo, branch }), {
    error: 'large',
  });
  data = new Error('sensitive upstream detail');
  assert.deepEqual(await send(read), { error: 'unavailable' });
  assert.deepEqual(await send(change), { error: 'conflict' });
  data = file;
  await send(read);
  data = new GitHubError('conflict');
  assert.deepEqual(await send(change), { error: 'conflict' });
});

test('revoked device credentials and cancellation prevent access under a stale login', async () => {
  let started!: (signal: AbortSignal) => void;
  const pending = new Promise<AbortSignal>((resolve) => {
    started = resolve;
  });
  let reading = false;
  const { send, connect, close } = client(async (uri, signal) => {
    if (uri === '/user') return { login };
    if (!reading) throw new GitHubError('login');
    started(signal);
    await new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve(), { once: true })
    );
    return file;
  });
  await connect();
  assert.deepEqual(await send(read), { error: 'login' });
  assert.deepEqual(await send(read), { error: 'disconnected' });
  reading = true;
  await connect();
  const response = send(read);
  const active = await pending;
  close();
  assert.ok(active.aborted);
  assert.deepEqual(await response, { error: 'cancelled' });
  assert.deepEqual(await send(read), { error: 'disconnected' });
  assert.deepEqual(await send({ action: 'start' }, AbortSignal.abort()), {
    error: 'cancelled',
  });
});

test('only a completed device grant activates its API and disconnect clears pending or active grants', async () => {
  let started = false;
  let ready = false;
  const { send } = client({
    async start() {
      started = true;
      return grant;
    },
    async poll() {
      if (!started) throw new GitHubError('expired');
      return { ready };
    },
    close() {
      started = false;
    },
    async session(uri) {
      return uri === '/user' ? { login } : file;
    },
  });
  assert.deepEqual(await send({ action: 'start' }), grant);
  assert.deepEqual(await send({ action: 'poll' }), {});
  assert.deepEqual(await send(read), { error: 'disconnected' });
  assert.equal(started, true);
  await send({ action: 'disconnect' });
  assert.equal(started, false);
  assert.deepEqual(await send({ action: 'poll' }), { error: 'expired' });
  await send({ action: 'start' });
  ready = true;
  assert.deepEqual(await send({ action: 'poll' }), { login });
  assert.deepEqual(await send({ action: 'poll' }), { error: 'invalid' });
  assert.deepEqual(await send(read), { sha, text: source });
  await send({ action: 'disconnect' });
  assert.equal(started, false);
  assert.deepEqual(await send(read), { error: 'disconnected' });
});

const git = '/repos/' + repo + '/git';
const parent = 'd'.repeat(40);
const root = 'e'.repeat(40);
const docs = 'f'.repeat(40);
const writing = login + '/gt-page/123abc';
const newDoc = { path: 'docs/New file.md', sha: null, text: '# New\n' };
const batch = {
  action: 'push',
  login,
  repo,
  branch: writing,
  base: branch,
  files: [{ path, sha, text: change.text }, newDoc],
  message: '  Save two files  ',
};

function head(name: string, value = parent) {
  return { ref: 'refs/heads/' + name, object: { type: 'commit', sha: value } };
}

test('list branches in pages and resolve only the exact branch name', async () => {
  const { send, connect } = client(async (uri, _, write) => {
    assert.equal(write, undefined);
    if (uri === '/user') return { login };
    if (uri === '/repos/' + repo + '/branches?per_page=100&page=2')
      return [
        { name: branch },
        { name: 'invalid/../path' },
        { name: 'main' },
        { name: 'stash.lock' },
      ];
    if (uri.endsWith('/git/ref/heads/work/edits')) return head(branch);
    if (uri.endsWith('/git/ref/heads/work')) return head(branch);
    throw new GitHubError('missing');
  });
  await connect();
  assert.deepEqual(await send({ action: 'branches', repo, page: 2 }), {
    branches: [branch, 'main'],
    more: false,
  });
  assert.deepEqual(await send({ action: 'branch', repo, branch }), {
    sha: parent,
  });
  assert.deepEqual(await send({ action: 'branch', repo, branch: 'work' }), {
    error: 'unavailable',
  });
  assert.deepEqual(await send({ action: 'branch', repo, branch: 'old' }), {
    error: 'missing',
  });
});

test('an open PR lists changed Markdown files across pages on the actual fork without writes or a tree walk', async () => {
  const pull = { action: 'pull', repo, number: 57 };
  const url = '/repos/' + repo + '/pulls/57';
  const info = {
    title: 'A draft',
    state: 'open',
    head: { ref: branch, repo: { full_name: 'writer/manual' } },
    changed_files: 102,
  };
  const reads: string[] = [];
  const { send, connect } = client(async (uri, _, write) => {
    assert.equal(write, undefined);
    if (uri === '/user') return { login };
    reads.push(uri);
    if (uri === url) return info;
    if (uri.endsWith('&page=1'))
      return [
        { status: 'modified', filename: 'draft.md' },
        { status: 'removed', filename: 'notes.md' },
        { status: 'modified', filename: '../outside.md' },
        ...Array.from({ length: 97 }, (_, i) => ({
          status: 'added',
          filename: i + '.ts',
        })),
      ];
    if (uri.endsWith('&page=2'))
      return [
        { status: 'renamed', filename: 'docs/Guide.mdx' },
        { status: 'added', filename: 'appendix.markdown' },
      ];
    throw new GitHubError('invalid');
  });
  await connect();
  assert.deepEqual(await send(pull), {
    repo: 'writer/manual',
    branch,
    title: info.title,
    files: ['draft.md', 'docs/Guide.mdx', 'appendix.markdown'],
  });
  assert.deepEqual(reads, [
    url,
    url + '/files?per_page=100&page=1',
    url + '/files?per_page=100&page=2',
  ]);
  info.changed_files = 3001;
  assert.deepEqual(await send(pull), { error: 'large' });
  info.state = 'closed';
  assert.deepEqual(await send(pull), { error: 'missing' });
});

async function repositoryApi() {
  const writes: unknown[] = [];
  const reads: string[] = [];
  const state = {
    exists: false,
    writingHead: parent,
    loseReply: false,
    offline: false,
    race: false,
    stale: false,
    truncated: false,
    mode: '100755',
  };
  const { send, connect } = client(async (uri, _signal, update) => {
    if (uri === '/user') return { login };
    if (update) {
      writes.push({ uri, ...update });
      if (uri === git + '/trees') return { sha: updated };
      if (uri === git + '/commits') return { sha: commit };
      if (state.race) throw new GitHubError('invalid');
      if (uri === git + '/refs') {
        state.exists = true;
        state.writingHead = commit;
        if (state.loseReply) throw new GitHubError('unavailable');
        return head(writing, commit);
      }
      if (uri === git + '/refs/heads/' + branch) return head(branch, commit);
      throw new GitHubError('unavailable');
    }
    reads.push(uri);
    if (uri === git + '/ref/heads/' + writing) {
      if (!state.exists) throw new GitHubError('missing');
      if (state.offline) throw new GitHubError('unavailable');
      return head(writing, state.writingHead);
    }
    if (uri.startsWith(git + '/ref/heads/'))
      return head(uri.slice((git + '/ref/heads/').length));
    if (uri === git + '/commits/' + parent)
      return { sha: parent, tree: { sha: root } };
    if (uri === git + '/trees/' + root)
      return {
        sha: root,
        truncated: state.truncated,
        tree: [
          { path: 'docs', type: 'tree', mode: '040000', sha: docs },
          { path: 'existing', type: 'blob', mode: '100644', sha },
          { path: 'folder.md', type: 'tree', mode: '040000', sha: docs },
        ],
      };
    if (uri === git + '/trees/' + docs)
      return {
        sha: docs,
        truncated: false,
        tree: [
          {
            path: 'Price #1.md',
            type: 'blob',
            mode: state.mode,
            sha: state.stale ? updated : sha,
          },
        ],
      };
    if (uri.includes('/contents/')) return file;
    throw new GitHubError('unavailable');
  });
  await connect();
  return { send, writes, reads, state };
}

test('a first push creates a single branch and commit for multiple files and preserves existing file modes', async () => {
  const { send, writes, reads } = await repositoryApi();
  assert.deepEqual(await send(batch), { error: 'conflict' });
  assert.equal(reads.length, 0);
  assert.deepEqual(await send(read), { sha, text: source });
  assert.deepEqual(await send(batch), { commit });
  assert.deepEqual(writes, [
    {
      uri: git + '/trees',
      method: 'POST',
      body: {
        base_tree: root,
        tree: [
          { path, type: 'blob', mode: '100755', content: change.text },
          {
            path: newDoc.path,
            type: 'blob',
            mode: '100644',
            content: newDoc.text,
          },
        ],
      },
    },
    {
      uri: git + '/commits',
      method: 'POST',
      body: { message: 'Save two files', parents: [parent], tree: updated },
    },
    {
      uri: git + '/refs',
      method: 'POST',
      body: { ref: 'refs/heads/' + writing, sha: commit },
    },
  ]);
  assert.equal(reads.filter((uri) => uri === git + '/trees/' + docs).length, 1);
});

test('a lost first push reply is confirmed by the exact writing branch head', async () => {
  const { send, reads, writes, state } = await repositoryApi();
  await send(read);
  state.loseReply = true;
  assert.deepEqual(await send(batch), { commit });
  assert.equal(reads.at(-1), git + '/ref/heads/' + writing);
  assert.equal(writes.length, 3);
});

test('a first push retry only accepts the same reviewed batch and attempted commit', async () => {
  const { send, writes, state } = await repositoryApi();
  await send(read);
  state.loseReply = true;
  state.offline = true;
  assert.deepEqual(await send(batch), { error: 'unavailable' });
  state.offline = false;
  await send(read);
  const edited = { ...newDoc, text: '# Later edit' };
  assert.deepEqual(await send({ ...batch, files: [batch.files[0], edited] }), {
    error: 'conflict',
  });
  assert.deepEqual(await send(batch), { commit });
  state.writingHead = parent;
  assert.deepEqual(await send(batch), { error: 'conflict' });
  assert.equal(writes.length, 3);
});

test('updates use fast-forward only and refresh their file baselines after a push', async () => {
  const { send, writes, state } = await repositoryApi();
  const next = { ...batch, base: undefined, branch };
  await send(read);
  state.race = true;
  assert.deepEqual(await send(next), { error: 'conflict' });
  const expected = {
    uri: git + '/refs/heads/' + branch,
    method: 'PATCH',
    body: { sha: commit, force: false },
  };
  assert.deepEqual(writes.at(-1), expected);
  assert.equal(writes.length, 3);
  state.race = false;
  assert.deepEqual(await send(next), { commit });
  assert.deepEqual(writes.at(-1), expected);
  assert.deepEqual(await send(next), { error: 'conflict' });
  assert.equal(writes.length, 6);
});

test('collisions, stale files, links, unreadable trees and account changes block the whole push', async () => {
  const { send, writes, state } = await repositoryApi();
  await send(read);
  for (const name of [path, 'folder.md', 'existing/page.md']) {
    assert.deepEqual(
      await send({ ...batch, files: [{ ...newDoc, path: name }] }),
      { error: 'conflict' }
    );
  }
  state.exists = true;
  assert.deepEqual(await send(batch), { error: 'conflict' });
  state.exists = false;
  state.stale = true;
  assert.deepEqual(await send(batch), { error: 'conflict' });
  state.stale = false;
  state.mode = '120000';
  assert.deepEqual(await send(batch), { error: 'conflict' });
  state.mode = '100644';
  state.truncated = true;
  assert.deepEqual(await send(batch), { error: 'large' });
  state.truncated = false;
  await send({ action: 'start' });
  assert.deepEqual(await send(batch), { error: 'disconnected' });
  assert.deepEqual(writes, []);
});

test('malformed batches and targets stop before any network access', async () => {
  const { send, reads, writes } = await repositoryApi();
  for (const invalid of [
    { action: 'pull', repo, number: 0 },
    { action: 'pull', repo, number: '1/files' },
    { action: 'branches', repo, page: 1.2 },
    { action: 'branch', repo, branch: '../main' },
    { ...batch, login: 'other' },
    { ...batch, branch: 'main' },
    { ...batch, branch: login + '/gt-page/a/b' },
    { ...batch, branch: 'someone-else/gt-page/xyz' },
    { ...batch, base: '../../main' },
    { ...batch, files: [] },
    { ...batch, files: [newDoc, newDoc] },
    {
      ...batch,
      files: [newDoc, { ...newDoc, path: newDoc.path + '/subpage.md' }],
    },
    ...['../notes.md', './article.md', 'app.js'].map((path) => ({
      ...batch,
      files: [{ ...newDoc, path }],
    })),
    { ...batch, files: [{ ...newDoc, text: '\0' }] },
    { ...batch, message: '' },
  ])
    assert.deepEqual(await send(invalid), { error: 'invalid' });
  assert.deepEqual(await send({ ...batch, files: Array(51).fill(newDoc) }), {
    error: 'large',
  });
  assert.deepEqual(
    await send({ ...batch, files: [{ ...newDoc, text: 'é'.repeat(524289) }] }),
    { error: 'large' }
  );
  assert.deepEqual([...reads, ...writes], []);
});

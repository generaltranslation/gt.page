import assert from 'node:assert/strict';
import test from 'node:test';
import type { GitHubRequests } from '../../page/src/library/githubProtocol.ts';
import { client } from './githubFixture.ts';
import { GitHubError, type GitHubWrite } from '../src/githubApi.ts';

const login = 'test-writer';
const repo = 'example/manual';
const branch = login + '/gt-page/af052c246e16';
const base = 'release/next&docs';
const input: GitHubRequests['createPull'] = {
  action: 'createPull',
  login,
  repo,
  branch,
  base,
  title: ' Edit the guide ',
  body: 'Notes\n\n- More examples in English.',
  draft: true,
};
const metadata = { full_name: repo, default_branch: base };
const opened = {
  number: 42,
  title: 'Edit the guide',
  state: 'open',
  head: { repo: metadata, ref: branch },
  base: { repo: metadata, ref: base },
  html_url: 'https://invalid.example/index.html',
};
const expected = {
  number: 42,
  title: opened.title,
  url: 'https://github.com/example/manual/pull/42',
};

async function fixture() {
  const state = {
    metadata,
    prs: [] as unknown[],
    result: opened as unknown,
    failure: undefined as Error | undefined,
    listed: 0,
    writes: [] as GitHubWrite[],
    calls: [] as string[],
  };
  const { send, connect } = client(async (path, _signal, update) => {
    if (path === '/user') return { login };
    state.calls.push(path);
    if (update) {
      assert.equal(path, '/repos/example/manual/pulls');
      state.writes.push(update);
      if (state.result) state.prs.push(state.result);
      if (state.failure) throw state.failure;
      return state.result;
    }
    if (path === '/repos/example/manual') return state.metadata;
    assert.equal(
      path,
      '/repos/example/manual/pulls?state=open&head=example%3Atest-writer%2Fgt-page%2Faf052c246e16&base=release%2Fnext%26docs'
    );
    state.listed++;
    return state.prs;
  });
  assert.deepEqual(await connect(), { login });
  return { state, send };
}

test('a PR opens from the writing branch into the same repository and retries reuse its canonical URL', async () => {
  const { state, send } = await fixture();
  assert.deepEqual(await send({ ...input, assignees: ['stranger'] }), expected);
  assert.deepEqual(
    await send({ ...input, title: 'Different title', draft: false }),
    expected
  );
  assert.deepEqual(state.writes, [
    {
      method: 'POST',
      body: {
        head: branch,
        base,
        title: opened.title,
        body: input.body,
        draft: true,
      },
    },
  ]);
  assert.equal(state.listed, 2);
});

test('invalid branches, identities and PR fields fail before any remote operation', async () => {
  const { state, send } = await fixture();
  for (const invalid of [
    { login: 'someone' },
    { branch: 'someone/gt-page/my-branch' },
    { branch: 'my-feature' },
    { branch: 'fork:' + branch },
    { repo: repo + '/pulls' },
    { base: branch },
    { base: 'x:main' },
    { title: '  ' },
    { title: 'x\ny' },
    { title: 'x\u2028y' },
    { title: 'x\uD800' },
    { title: 42 },
    { title: 'x'.repeat(257) },
    { body: 'y'.repeat(65_537) },
    { body: '\0' },
    { body: null },
    { draft: 'true' },
  ])
    assert.deepEqual(await send({ ...input, ...invalid }), {
      error: 'invalid',
    });
  await send({ action: 'disconnect' });
  assert.deepEqual(await send(input), { error: 'disconnected' });
  assert.deepEqual(state.calls, []);
});

test('changed defaults and transferred repositories require a fresh destination', async () => {
  const { state, send } = await fixture();
  state.metadata = { ...metadata, default_branch: 'main' };
  assert.deepEqual(await send(input), { error: 'conflict' });
  state.metadata = { ...metadata, full_name: 'new-owner/manual' };
  assert.deepEqual(await send(input), { error: 'conflict' });
  assert.deepEqual(state.writes, []);
});

test('a failed POST can be reconciled without submitting another PR', async () => {
  for (const failure of [
    new Error('lost response'),
    new GitHubError('invalid'),
  ]) {
    const { state, send } = await fixture();
    state.failure = failure;
    assert.deepEqual(await send({ ...input, draft: false }), expected);
    assert.equal(state.listed, 2);
    assert.equal(state.writes.length, 1);
    assert.equal(state.writes[0]?.body.draft, false);
  }
  const { state, send } = await fixture();
  state.result = undefined;
  state.failure = new GitHubError('denied');
  assert.deepEqual(await send(input), { error: 'denied' });
  assert.equal(state.listed, 1);
  state.failure = new GitHubError('invalid');
  assert.deepEqual(await send(input), { error: 'invalid' });
  assert.equal(state.listed, 3);
});

test('the host never returns a closed, malformed or mismatched PR to the renderer', async () => {
  const { state, send } = await fixture();
  for (const invalid of [
    { state: 'closed' },
    { number: -1 },
    { head: { ...opened.head, ref: 'other' } },
    { head: { ...opened.head, repo: { full_name: 'fork/manual' } } },
    { base: { ...opened.base, ref: 'other' } },
    { base: { ...opened.base, repo: { full_name: 'fork/manual' } } },
  ]) {
    state.prs = [{ ...opened, ...invalid }];
    assert.deepEqual(await send(input), { error: 'unavailable' });
  }
  assert.deepEqual(state.writes, []);
  state.prs = [];
  state.result = { ...opened, number: '42?redirect=1' };
  assert.deepEqual(await send(input), { error: 'unavailable' });
});

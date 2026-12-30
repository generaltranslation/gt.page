import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { GitHubAccessError, githubFile } from '../src/library/github.ts';
import {
  githubLogin,
  getGitHubTarget,
  commitGitHubFile,
  readAuthenticatedGitHubFile,
} from '../src/library/githubCommit.ts';
import {
  githubCommitErrors as errors,
  githubErrors,
  integrationErrors,
} from '../src/library/errors.ts';

const token = 'test-token';
const signal = new AbortController().signal;
const repo = 'sample/docs';
const api = 'https://api.github.com/repos/' + repo;
const branch = 'feature/intro';
const path = 'docs/Café #1%.mdx';
const encoded = 'docs/Caf%C3%A9%20%231%25.mdx';
const url = 'https://github.com/sample/docs/blob/feature%2Fintro/' + encoded;
const sha = 'a'.repeat(40);
const text = '\uFEFF# 🌊\r\n';
const target = { repo, branch, path, sha, text };
const heads = [
  { ref: 'refs/heads/feature-2' },
  { ref: 'refs/heads/' + branch },
];
const file = {
  type: 'file',
  path,
  sha,
  size: Buffer.byteLength(text),
  encoding: 'base64',
  content: Buffer.from(text).toString('base64') + '\n',
};

function replies(t: TestContext, ...queue: unknown[]) {
  return t.mock.method(globalThis, 'fetch', async () => {
    const item = queue.shift();
    if (item instanceof Error) throw item;
    if (item instanceof Response) return item;
    return Response.json(item);
  });
}

function linked(ref: string) {
  const source = githubFile(url.replace('feature%2Fintro', ref));
  assert.ok(source);
  return source;
}

test('GitHub login and file reads use only the API and resolve a unique slash branch', async (t) => {
  const get = replies(
    t,
    { login: 'someone' },
    heads,
    [{ ref: 'refs/tags/feature-1' }],
    file
  );
  assert.equal(await githubLogin(token, signal), 'someone');
  assert.deepEqual(
    await getGitHubTarget(url + '?token=ignored#L2', token, signal),
    target
  );
  assert.deepEqual(
    get.mock.calls.map((call) => call.arguments[0]),
    [
      'https://api.github.com/user',
      api + '/git/matching-refs/heads/feature',
      api + '/git/matching-refs/tags/feature',
      api + '/contents/' + encoded + '?ref=feature%2Fintro',
    ]
  );
  for (const call of get.mock.calls) {
    const [, init] = call.arguments;
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.referrerPolicy, 'no-referrer');
    assert.equal(init?.cache, 'no-store');
    assert.equal(
      new Headers(init?.headers).get('Authorization'),
      'Bearer ' + token
    );
    assert.ok(init?.signal instanceof AbortSignal);
  }
});

test('authenticated imports keep the original source and only send credentials to the GitHub API', async (t) => {
  const get = replies(t, heads, [], {
    ...file,
    download_url: 'https://untrusted.invalid',
  });
  const source = linked(branch);
  const draft = await readAuthenticatedGitHubFile(source, token, signal);
  assert.equal(draft.githubUrl, source.url);
  assert.equal(draft.githubSource, text);
  assert.equal(draft.content.attrs?.format, 'mdx');
  assert.equal(draft.content.content?.[0]?.type, 'heading');
  assert.equal(draft.content.content?.[0]?.content?.[0]?.text, '🌊');
  assert.ok(!JSON.stringify(draft).includes(token));
  assert.equal(get.mock.callCount(), 3);
  for (const call of get.mock.calls) {
    const [endpoint, init] = call.arguments;
    assert.ok(typeof endpoint === 'string' && endpoint.startsWith(api + '/'));
    assert.equal(init?.method, 'GET');
    assert.equal(
      new Headers(init?.headers).get('Authorization'),
      'Bearer ' + token
    );
  }
});

test('authenticated reads support slash tags, explicit refs and commit IDs', async (t) => {
  const tags = [{ ref: 'refs/tags/nightly/v1' }];
  const get = replies(t, [], tags, file, tags, file, heads, file, file, file);
  for (const ref of [
    'nightly/v1',
    'refs/tags/nightly/v1',
    'refs/heads/' + branch,
    sha,
    sha.slice(0, 7),
  ]) {
    const source = linked(ref);
    const draft = await readAuthenticatedGitHubFile(source, token, signal);
    assert.equal(draft.githubUrl, source.url);
    assert.equal(draft.githubSource, text);
    assert.equal(
      get.mock.calls.at(-1)?.arguments[0],
      api + '/contents/' + encoded + '?ref=' + encodeURIComponent(ref)
    );
  }
  assert.ok(
    get.mock.calls.every((call) => call.arguments[1]?.method === 'GET')
  );
});

test('authenticated reads refuse ambiguous refs and invalid file data', async (t) => {
  const get = replies(
    t,
    heads,
    [{ ref: 'refs/tags/feature' }],
    { ...file, path: 'different.md' },
    { ...file, content: '/w==', size: 1 },
    { ...file, encoding: 'none' },
    { ...file, sha: 'b'.repeat(40) }
  );
  await assert.rejects(
    readAuthenticatedGitHubFile(linked(branch), token, signal),
    { message: errors.branch }
  );
  assert.equal(get.mock.callCount(), 2);
  for (let i = 0; i < 3; i++)
    await assert.rejects(
      readAuthenticatedGitHubFile(linked(sha), token, signal),
      { message: integrationErrors.invalid }
    );
  assert.equal(get.mock.calls.at(-1)?.arguments[0], api + '/git/blobs/' + sha);
});

test('authenticated access errors keep API messages and never include rate limits', async (t) => {
  const statuses: [number, string][] = [
    [401, errors.auth],
    [403, errors.denied],
    [404, errors.missing],
  ];
  replies(
    t,
    ...statuses.map(([status]) => new Response('private', { status })),
    new Response(null, { status: 403, headers: { 'retry-after': '60' } })
  );
  const read = () => readAuthenticatedGitHubFile(linked(sha), token, signal);
  for (const [status, message] of statuses)
    await assert.rejects(
      read(),
      (error) =>
        error instanceof GitHubAccessError &&
        error.status === status &&
        error.message === message
    );
  await assert.rejects(
    read(),
    (error) =>
      error instanceof Error &&
      !(error instanceof GitHubAccessError) &&
      error.message === githubErrors.limit
  );
});

test('the 2 MiB limit includes bytes fetched by immutable SHA for omitted contents', async (t) => {
  const size = 2 * 1024 * 1024;
  const large = 'é'.repeat(size / 2);
  const get = replies(
    t,
    heads,
    [],
    { ...file, size, encoding: 'none', content: '' },
    { sha, encoding: 'base64', content: Buffer.from(large).toString('base64') },
    heads,
    [],
    { ...file, size: size + 1, encoding: 'none', content: '' }
  );
  assert.equal((await getGitHubTarget(url, token, signal)).text, large);
  assert.equal(get.mock.calls[3]?.arguments[0], api + '/git/blobs/' + sha);
  await assert.rejects(getGitHubTarget(url, token, signal), {
    message: integrationErrors.tooLarge,
  });
  await assert.rejects(
    commitGitHubFile(target, large + 'x', 'Update', token, signal),
    { message: integrationErrors.tooLarge }
  );
  assert.equal(get.mock.callCount(), 7);
});

test('commit links, tags, lookalike refs and ambiguous branches cannot become write targets', async (t) => {
  const get = replies(t, [], [{ ref: 'refs/heads/featureX' }], heads, [
    { ref: 'refs/tags/feature/intro' },
  ]);
  for (const ref of [sha, 'refs/tags/v1', 'v1', 'feature', 'feature/intro']) {
    await assert.rejects(
      getGitHubTarget(url.replace('feature%2Fintro', ref), token, signal),
      { message: errors.branch }
    );
  }
  assert.equal(get.mock.callCount(), 4);
});

test('malformed file metadata and invalid UTF-8 cannot become write targets', async (t) => {
  const cases = [
    { type: 'dir' },
    { path: 'different.md' },
    { sha: 'other' },
    { size: 0 },
    { size: 1, content: '/w==' },
    { size: 1, content: 'AA==' },
    { size: 1, content: '?' },
  ];
  replies(t, ...cases.flatMap((mod) => [heads, [], { ...file, ...mod }]));
  for (const _ of cases)
    await assert.rejects(getGitHubTarget(url, token, signal), {
      message: integrationErrors.invalid,
    });
});

test('one PUT updates the exact reviewed branch and blob, preserving UTF-8 and BOM', async (t) => {
  const id = 'b'.repeat(40);
  const put = replies(t, {
    commit: { sha: id, html_url: 'https://elsewhere.invalid' },
  });
  const edit = text + '世界\r\n';
  assert.equal(
    await commitGitHubFile(target, edit, ' Update ', token, signal),
    'https://github.com/' + repo + '/commit/' + id
  );
  assert.equal(put.mock.callCount(), 1);
  const [endpoint, init] = put.mock.calls[0]!.arguments;
  assert.equal(endpoint, api + '/contents/' + encoded);
  assert.equal(init?.method, 'PUT');
  assert.equal(init?.redirect, 'error');
  assert.equal(
    new Headers(init?.headers).get('Content-Type'),
    'application/json'
  );
  assert.ok(typeof init?.body === 'string');
  assert.deepEqual(JSON.parse(init.body), {
    branch,
    sha,
    message: 'Update',
    content: Buffer.from(edit).toString('base64'),
  });
});

test('invalid inputs and cancellation never send credentials', async (t) => {
  const get = replies(t);
  const source = linked(branch);
  for (const mod of [
    { rawUrl: 'https://untrusted.invalid/README.md' },
    { url: linked(sha).url },
    { name: 'other.md' },
  ])
    await assert.rejects(
      readAuthenticatedGitHubFile({ ...source, ...mod }, token, signal),
      {
        message: githubErrors.invalidUrl,
      }
    );
  await assert.rejects(
    readAuthenticatedGitHubFile(source, token, AbortSignal.abort()),
    { name: 'AbortError' }
  );
  await assert.rejects(
    getGitHubTarget(url.replace('github.com', 'other.com'), token, signal)
  );
  await assert.rejects(githubLogin('invalid\ntoken', signal));
  for (const mod of [
    { repo: 'gt/other/../docs' },
    { path: '../unsafe.md' },
    { path: 'test.js' },
    { branch: '' },
    { sha: '' },
  ])
    await assert.rejects(
      commitGitHubFile({ ...target, ...mod }, 'edit', 'Update', token, signal)
    );
  await assert.rejects(commitGitHubFile(target, 'edit', ' ', token, signal), {
    message: errors.emptyCommitMessage,
  });
  await assert.rejects(
    commitGitHubFile(target, 'edit', 'Update', token, AbortSignal.abort()),
    { name: 'AbortError' }
  );
  assert.equal(get.mock.callCount(), 0);
});

test('failed or uncertain commits never retry or expose API details', async (t) => {
  const cases: [number, string][] = [
    [401, errors.auth],
    [403, errors.denied],
    [404, errors.missing],
    [409, errors.conflict],
    [422, errors.rejected],
    [429, githubErrors.limit],
    [500, errors.unconfirmed],
  ];
  const put = replies(
    t,
    ...cases.map(([status]) => new Response('private details', { status })),
    Error(token),
    { commit: { sha: 'not a SHA' } }
  );
  for (const message of [
    ...cases.map(([, error]) => error),
    errors.unconfirmed,
    errors.unconfirmed,
  ])
    await assert.rejects(
      commitGitHubFile(target, 'edit', 'Update', token, signal),
      { message }
    );
  assert.equal(put.mock.callCount(), cases.length + 2);
});

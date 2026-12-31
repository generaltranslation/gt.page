import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { makeDocument } from '../src/library/documents.ts';
import {
  githubCommitErrors,
  githubErrors,
  integrationErrors,
} from '../src/library/errors.ts';
import { createIntegrations } from '../src/library/integrations.ts';

const signal = new AbortController().signal;
const context = { drafts: [], signal };
const repo = 'https://github.com/example/docs/blob/';
const draft = {
  ...makeDocument(),
  githubUrl: repo + 'main/content/guide/index.md',
};
const files = ['content/guide/index.md', 'content/guide/setup.mdx'];

type Input = Parameters<typeof fetch>[0];
const address = (input: Input) =>
  input instanceof Request ? input.url : input.toString();

// Serve a file listing for one ref, and any file as Markdown.
function github(t: TestContext, ref = 'main') {
  return t.mock.method(globalThis, 'fetch', async (input: Input) => {
    const url = address(input);
    if (url.endsWith('/user')) return Response.json({ login: 'writer' });
    if (url.includes('/git/matching-refs/heads/'))
      return Response.json([{ ref: 'refs/heads/' + ref }]);
    if (url.includes('/git/matching-refs/')) return Response.json([]);
    if (url.includes('/contents/'))
      return Response.json({
        type: 'file',
        path: files[1],
        sha: 'a'.repeat(40),
        size: 7,
        encoding: 'base64',
        content: btoa('# Setup'),
      });
    if (url.startsWith('https://raw.')) return new Response('# Setup');
    return url.includes(`/git/trees/${encodeURIComponent(ref)}?`)
      ? Response.json({
          tree: files.map((path) => ({ path, type: 'blob' })),
        })
      : new Response(null, { status: 404 });
  });
}

test('a site path opens the repository file, then returns to its draft', async (t) => {
  const request = github(t);
  const registry = createIntegrations();
  const link = registry.follow(draft, '/guide/setup#install');
  assert.equal(link?.provider, 'github');
  const result = await link.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.githubUrl, repo + 'main/content/guide/setup.mdx');
  assert.equal(result.doc.githubAccess, undefined);
  assert.equal(request.mock.callCount(), 2);

  const again = registry.follow(draft, './setup');
  assert.deepEqual(await again?.open({ drafts: [result.doc], signal }), {
    kind: 'resume',
    id: result.doc.id,
  });
  assert.equal(request.mock.callCount(), 2, 'the listing is reused');
});

test('a branch containing slashes keeps its name in the linked address', async (t) => {
  github(t, 'docs/next');
  const source = {
    ...draft,
    githubUrl: repo + 'docs/next/content/guide/index.md',
  };
  const link = createIntegrations().follow(source, './setup.mdx');
  const result = await link!.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(
    result.doc.githubUrl,
    repo + 'docs/next/content/guide/setup.mdx'
  );
});

test('a missing public page is an error and never a request to sign in', async (t) => {
  github(t);
  const link = createIntegrations().follow(draft, './missing');
  await assert.rejects(link!.open(context), {
    message: integrationErrors.page,
  });
});

test('a private page asks for access first, then opens the linked file', async (t) => {
  const request = github(t);
  const registry = createIntegrations();
  const source = { ...draft, githubAccess: 'private' as const };
  const prompt = await registry.follow(source, './setup')!.open(context);
  assert.equal(prompt.kind, 'authorize');
  assert.equal(prompt.message, githubCommitErrors.auth);
  assert.equal(request.mock.callCount(), 0);

  await registry.github.connect({ token: 'test-token', signal });
  const result = await prompt.proceed(signal);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.githubAccess, 'private');
  for (const { arguments: call } of request.mock.calls) {
    assert.match(address(call[0]), /^https:\/\/api\.github\.com\//);
    assert.equal(call[1]?.redirect, 'error');
    assert.equal(
      new Headers(call[1]?.headers).get('Authorization'),
      'Bearer test-token'
    );
  }
  // With access confirmed, a file missing from the listing doesn't exist.
  await assert.rejects(registry.follow(source, './missing')!.open(context), {
    message: integrationErrors.page,
  });
});

test('a rate limit is reported and the next click requests the listing again', async (t) => {
  const request = github(t);
  request.mock.mockImplementationOnce(
    async () => new Response(null, { status: 429 })
  );
  const link = createIntegrations().follow(draft, './setup')!;
  await assert.rejects(link.open(context), { message: githubErrors.limit });
  assert.equal((await link.open(context)).kind, 'draft');
});

test('links from a Markdown website resolve against its address', () => {
  const registry = createIntegrations();
  const page = {
    ...makeDocument(),
    markdownUrl: 'https://example.org/docs/guide/index.md',
  };
  for (const [href, url] of [
    ['./setup', 'https://example.org/docs/guide/setup'],
    ['../api.md#usage', 'https://example.org/docs/api.md'],
    ['/start', 'https://example.org/start'],
  ] as const)
    assert.equal(registry.follow(page, href)?.url, url);
  assert.equal(registry.follow(makeDocument(), './setup'), undefined);
});

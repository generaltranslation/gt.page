import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { makeDocument } from '../src/library/documents.ts';
import { githubErrors, integrationErrors } from '../src/library/errors.ts';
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
  assert.equal(request.mock.callCount(), 2);
  for (const { arguments: call } of request.mock.calls) {
    assert.equal(call[1]?.credentials, 'omit');
    assert.ok(!new Headers(call[1]?.headers).has('Authorization'));
  }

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

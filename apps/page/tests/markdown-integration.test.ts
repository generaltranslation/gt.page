import assert from 'node:assert/strict';
import test from 'node:test';
import { readDocument } from '../src/library/documents.ts';
import { integrationErrors } from '../src/library/errors.ts';
import { createIntegrations } from '../src/library/integrations.ts';
import { sourceUrl } from '../src/library/sourceUrl.ts';

const site =
  'https://generaltranslation.com/en-US/docs/platform/core/v12/quickstart';
const signal = new AbortController().signal;
const context = { drafts: [], signal };

test('the quickstart link finds .md and both addresses resume the edited draft', async (t) => {
  const registry = createIntegrations();
  const request = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response('\uFEFF# Quickstart\n\n**Welcome**', {
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
      })
  );
  const path = '/' + site.replace('://', ':/');
  const origin = 'http://localhost:3010';
  for (const input of [
    sourceUrl(path, '?safe=1')!,
    site.replace('://', ':/'),
    site.slice('https://'.length),
    'https://gt.page/' + site,
    origin + path,
    site + '/?token=ignored#section',
  ]) {
    const link = registry.resolve(input, origin);
    assert.equal(link?.url, site);
    assert.ok(link.discover);
  }
  assert.equal(request.mock.callCount(), 0);
  const link = registry.resolve(origin + path, origin)!;
  const result = await link.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.title, 'quickstart');
  assert.equal(result.doc.importFormat, 'md');
  assert.equal(result.doc.content.content?.[0]?.type, 'heading');
  assert.equal(
    result.doc.content.content?.[1]?.content?.[0]?.marks?.[0]?.type,
    'strong'
  );
  assert.equal(result.doc.githubUrl, undefined);
  const draft = readDocument({ ...result.doc, title: 'Edited' });
  assert.deepEqual(registry.current(draft), {
    provider: 'markdown',
    url: site + '.md',
  });
  for (const input of [site, site + '.md#heading']) {
    const again = registry.resolve(input)!;
    assert.deepEqual(await again.open({ drafts: [draft], signal }), {
      kind: 'resume',
      id: draft.id,
    });
  }
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0]!.arguments;
  assert.equal(url, site + '.md');
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.referrerPolicy, 'no-referrer');
  assert.ok(options?.signal instanceof AbortSignal);
});

test('direct files keep their extension and name without suffixes or credentials', async (t) => {
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<Note value={42} />')
  );
  for (const ext of ['.MDX', '.md', '.markdown']) {
    const url = 'https://example.org/files/Caf%C3%A9%20%23%201' + ext;
    const link = createIntegrations().resolve(url + '?token=ignored#heading');
    assert.equal(link?.url, url);
    assert.equal(link.discover, false);
    const result = await link.open(context);
    assert.equal(result.kind, 'draft');
    assert.equal(result.doc.title, 'Café # 1');
    assert.equal(result.doc.importFormat, ext === '.MDX' ? 'mdx' : 'md');
    assert.ok(!JSON.stringify(result.doc).includes('ignored'));
    assert.equal(get.mock.callCount(), 1);
    assert.equal(get.mock.calls[0]?.arguments[0], url);
    get.mock.resetCalls();
  }
});

test('a missing .md or HTML shell falls through to MDX, preserving components as source', async (t) => {
  const source = '<Card answer={42} />';
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(source, { headers: { 'content-type': 'text/mdx' } })
  );
  for (const missing of [
    new Response(null, { status: 404 }),
    new Response('Login', { headers: { 'Content-Type': 'text/html' } }),
    new Response('<!DOCTYPE html><html><body>App</body></html>'),
  ]) {
    get.mock.mockImplementationOnce(async () => missing);
    const result = await createIntegrations().resolve(site)!.open(context);
    assert.equal(result.kind, 'draft');
    assert.equal(result.doc.markdownUrl, site + '.mdx');
    assert.equal(result.doc.importFormat, 'mdx');
    const node = result.doc.content.content?.[0];
    assert.equal(node?.type, 'mdx_component');
    assert.equal(node.attrs?.open, source);
    assert.deepEqual(
      get.mock.calls.map((call) => call.arguments[0]),
      [site + '.md', site + '.mdx']
    );
    get.mock.resetCalls();
  }
});

test('a site can serve Markdown at the original page URL, but ordinary text is not a match', async (t) => {
  let type = 'text/plain';
  const get = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url === site
      ? new Response('# Guide', { headers: { 'Content-Type': type } })
      : new Response(null, { status: 404 })
  );
  const link = createIntegrations().resolve(site)!;
  await assert.rejects(link.open(context), {
    message: integrationErrors.markdown,
  });
  type = 'text/markdown';
  const result = await link.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.markdownUrl, site);
  const [url, options] = get.mock.calls.at(-1)!.arguments;
  assert.equal(url, site);
  assert.match(
    new Headers(options?.headers).get('accept') ?? '',
    /text\/markdown/
  );
});

test('a blocked browser download retries only the public path through the same origin', async (t) => {
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('# Guide')
  );
  get.mock.mockImplementationOnce(async () => {
    throw new TypeError('blocked');
  });
  const link = createIntegrations().resolve(site + '.md?secret=value')!;
  const result = await link.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(get.mock.callCount(), 2);
  const [url, options] = get.mock.calls[1]!.arguments;
  assert.equal(url, '/markdown');
  assert.equal(options?.method, 'POST');
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.body, JSON.stringify({ url: site + '.md' }));
});

test('unsafe URLs and invalid special-provider links cannot trigger web discovery', () => {
  for (const input of [
    'javascript:alert(1)',
    'file:///private.md',
    'data:text/markdown,hello',
    'Read ' + site,
    'README.md',
    site + '\n' + site,
    'https://user:pass@example.org/guide.md',
    'https://example.org/path/%2e%2e/file.md',
    'https://example.org/bad%zz.md',
    'https://example.org/bad%00.md',
    'https://example.org/x%2fy.md',
    'https://example.org\\@site.org/guide.md',
    'https://github.com/user/repo/tree/main',
    'https://raw.githubusercontent.com/user/repo/main/not.txt',
    'https://docs.google.com/document/d/file/edit?tab=bad&tab=2',
  ])
    assert.equal(createIntegrations().resolve(input), undefined, input);
});

test('failed direct imports never turn HTML, JSON, invalid MDX or oversized files into drafts', async (t) => {
  const get = t.mock.method(globalThis, 'fetch', async () => assert.fail());
  const link = createIntegrations().resolve(site + '.mdx')!;
  for (const response of [
    new Response('<html>Missing</html>'),
    Response.json({ login: true }),
    new Response('bad\0'),
    new Response(Uint8Array.of(0xff)),
    new Response('<Broken>{'),
    new Response('a'.repeat(2 * 1024 * 1024 + 1)),
  ]) {
    get.mock.mockImplementationOnce(async () => response);
    await assert.rejects(link.open(context), { name: 'Error' });
  }
  assert.equal(get.mock.callCount(), 6);
});

test('aborted discovery never opens a draft or tries the next candidate', async (t) => {
  const controller = new AbortController();
  const get = t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    throw new TypeError('aborted');
  });
  const link = createIntegrations().resolve(site)!;
  await assert.rejects(link.open({ drafts: [], signal: AbortSignal.abort() }), {
    name: 'AbortError',
  });
  assert.equal(get.mock.callCount(), 0);
  await assert.rejects(link.open({ drafts: [], signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.equal(get.mock.callCount(), 1);
});

import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { makeDocument } from '../src/library/documents.ts';
import { GoogleClient, GoogleError } from '../src/library/googleClient.ts';
import { createGoogleIntegration } from '../src/library/googleIntegration.ts';
import {
  createIntegrations,
  type IntegrationId,
} from '../src/library/integrations.ts';
import {
  githubCommitErrors,
  githubErrors,
  integrationErrors,
} from '../src/library/errors.ts';
import { integrationMessages } from '../src/library/messages.en-US.ts';

const githubUrl = 'https://github.com/example/docs/blob/main/README.md';
const raw = 'https://raw.githubusercontent.com/example/docs/main/README.md';
const googleUrl = 'https://docs.google.com/document/d/guide/edit?tab=t.2';
const signal = new AbortController().signal;
const context = { drafts: [], signal };

test('registry identifies supported files and capabilities without connecting', (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail());
  const registry = createIntegrations();
  const files: Record<IntegrationId, string> = {
    github: githubUrl,
    'google-docs': googleUrl,
    markdown: 'https://example.org/file.md',
  };
  for (const provider of registry.providers) {
    const link = registry.resolve(files[provider.id]);
    assert.equal(link?.provider, provider.id);
    assert.equal(link?.url, files[provider.id]);
    assert.equal(provider.connected, false);
  }
  assert.deepEqual(registry.github.capabilities, {
    save: 'commit',
    comments: false,
  });
  assert.deepEqual(registry.googleDocs.capabilities, {
    save: 'autosave',
    comments: true,
  });
  for (const value of [
    'ftp://example.org/file.md',
    'https://github.com/example/docs/tree/main',
    googleUrl.replace('docs.google.com', 'docs.google.com.invalid'),
    githubUrl + '\n' + googleUrl,
  ])
    assert.equal(registry.resolve(value), undefined);
  assert.equal(fetch.mock.callCount(), 0);
});

test('raw GitHub links open once, then resume the existing edited draft without fetching', async (t) => {
  const registry = createIntegrations();
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('# Original')
  );
  const link = registry.resolve(raw + '?token=ignored');
  assert.ok(link);
  assert.equal(link.url, githubUrl);
  const result = await link.open(context);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.githubSource, '# Original');
  const edited = { ...result.doc, content: makeDocument().content };
  const page = registry.resolve(githubUrl + '#L1');
  assert.ok(page);
  assert.deepEqual(await page.open({ drafts: [edited], signal }), {
    kind: 'resume',
    id: edited.id,
  });
  assert.equal(registry.current(edited)?.url, githubUrl);
  await assert.rejects(
    page.open({ drafts: [edited], signal: AbortSignal.abort() }),
    { name: 'AbortError' }
  );
  assert.equal(get.mock.callCount(), 1);
  assert.equal(get.mock.calls[0]?.arguments[0], raw);
});

test('GitHub credentials authorize only the workspace that connected', async (t) => {
  const first = createIntegrations();
  const second = createIntegrations();
  const token = 'memory-only-test-token';
  const sha = 'a'.repeat(40);
  const change = {
    target: {
      repo: 'example/docs',
      branch: 'main',
      path: 'README.md',
      sha,
      text: 'Original',
    },
    text: 'Edited',
    message: 'Edit README',
    signal,
  };
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ login: 'writer', commit: { sha } })
  );
  await first.github.connect({ token, signal });
  assert.equal(first.github.login, 'writer');
  assert.equal(second.github.connected, false);
  assert.notEqual(first.googleDocs.client, second.googleDocs.client);
  assert.notEqual(first.googleDocs.session, second.googleDocs.session);
  assert.ok(!JSON.stringify(first.github).includes(token));
  await assert.rejects(second.github.save(change), {
    message: githubCommitErrors.auth,
  });
  assert.equal(
    await first.github.save(change),
    'https://github.com/example/docs/commit/' + sha
  );
  const init = request.mock.calls[1]?.arguments[1];
  assert.equal(init?.method, 'PUT');
  assert.equal(
    new Headers(init?.headers).get('Authorization'),
    'Bearer ' + token
  );
  first.github.disconnect();
  assert.equal(first.github.login, undefined);
  await assert.rejects(first.github.save(change), {
    message: githubCommitErrors.auth,
  });
  assert.equal(request.mock.callCount(), 2);
});

function docs(t: TestContext, connected = true) {
  const client = new GoogleClient({
    clientId: 'client',
    apiKey: 'key',
    appId: '123',
  });
  t.mock.getter(client, 'connected', () => connected);
  const connect = t.mock.method(client, 'connect', async () => {
    connected = true;
    return true;
  });
  const prepare = t.mock.method(client, 'prepare', async () => {});
  const pick = t.mock.method(client, 'pick', async () => 'guide');
  const google = createGoogleIntegration(client);
  const open = t.mock.method(google.session, 'open', async () => true);
  const link = google.resolve(googleUrl);
  assert.ok(link);
  return { link, open, connect, prepare, pick };
}

test('a Docs link waits for a click to connect and opens the original tab without a picker if authorized', async (t) => {
  const { link, open, connect, prepare, pick } = docs(t, false);
  const prompt = await link.open(context);
  assert.equal(prompt.kind, 'prompt');
  assert.equal(prompt.label, integrationMessages.connectGoogle);
  prompt.prepare?.();
  assert.equal(prepare.mock.callCount(), 1);
  assert.equal(connect.mock.callCount(), 0);
  assert.equal(open.mock.callCount(), 0);
  assert.deepEqual(await prompt.proceed(signal), { kind: 'live' });
  assert.deepEqual(connect.mock.calls[0]?.arguments, [signal]);
  assert.deepEqual(open.mock.calls[0]?.arguments, ['guide', 't.2', signal]);
  assert.equal(pick.mock.callCount(), 0);
});

test('expired Google access pauses a linked open until the user reconnects', async (t) => {
  const { link, open, connect, pick } = docs(t);
  open.mock.mockImplementationOnce(async () => {
    throw new GoogleError('expired');
  });
  const prompt = await link.open(context);
  assert.equal(prompt.kind, 'prompt');
  assert.equal(prompt.label, integrationMessages.connectGoogle);
  assert.equal(connect.mock.callCount(), 0);
  assert.equal(open.mock.callCount(), 1);
  assert.deepEqual(await prompt.proceed(signal), { kind: 'live' });
  assert.deepEqual(open.mock.calls[1]?.arguments, ['guide', 't.2', signal]);
  assert.equal(pick.mock.callCount(), 0);
});

test('Drive access retries only the document from the link, even after a wrong selection or cancelled picker', async (t) => {
  const { link, open, connect, pick } = docs(t);
  open.mock.mockImplementationOnce(async () => {
    throw new GoogleError('missing');
  });
  const prompt = await link.open(context);
  assert.equal(prompt.kind, 'prompt');
  assert.equal(prompt.label, integrationMessages.chooseGoogle);
  assert.equal(pick.mock.callCount(), 0);
  pick.mock.mockImplementationOnce(async () => 'another-file');
  const wrong = await prompt.proceed(signal);
  assert.equal(wrong.kind, 'prompt');
  assert.deepEqual(pick.mock.calls[0]?.arguments, [signal, 'guide']);
  assert.equal(wrong.error, integrationErrors.wrongGoogle);
  assert.equal(wrong.message, prompt.message);
  assert.ok(wrong.covered);
  pick.mock.mockImplementationOnce(async () => undefined);
  const retry = await wrong.proceed(signal);
  assert.equal(retry.kind, 'prompt');
  assert.equal(retry.error, undefined);
  assert.equal(open.mock.callCount(), 1);
  assert.deepEqual(await retry.proceed(signal), { kind: 'live' });
  assert.deepEqual(open.mock.calls[1]?.arguments, ['guide', 't.2', signal]);
  assert.equal(connect.mock.callCount(), 0);
});

test('aborting a Docs link while Drive is open prevents a late selection replacing the active file', async (t) => {
  const { link, open, pick } = docs(t);
  const controller = new AbortController();
  open.mock.mockImplementationOnce(async () => {
    throw new GoogleError('denied');
  });
  const prompt = await link.open({ drafts: [], signal: controller.signal });
  assert.equal(prompt.kind, 'prompt');
  pick.mock.mockImplementationOnce(async (signal) => {
    assert.equal(signal, controller.signal);
    controller.abort();
    return 'guide';
  });
  await assert.rejects(prompt.proceed(controller.signal), {
    name: 'AbortError',
  });
  assert.equal(open.mock.callCount(), 1);
});

test('Docs setup, connection and session failures surface without starting a picker', async (t) => {
  const unconfigured = createIntegrations().resolve(googleUrl);
  assert.ok(unconfigured);
  await assert.rejects(unconfigured.open(context), { code: 'setup' });
  const { link, open, pick } = docs(t);
  open.mock.mockImplementationOnce(async () => {
    throw new GoogleError('unavailable');
  });
  await assert.rejects(link.open(context), { code: 'unavailable' });
  open.mock.mockImplementationOnce(async () => false);
  await assert.rejects(link.open(context), { code: 'conflict' });
  assert.equal(pick.mock.callCount(), 0);
});

test('the live Docs tab takes precedence over the previous GitHub draft only while open', async (t) => {
  const registry = createIntegrations();
  const draft = { ...makeDocument(), githubUrl };
  const { client, session } = registry.googleDocs;
  t.mock.getter(client, 'configured', () => true);
  t.mock.getter(client, 'connected', () => true);
  t.mock.method(client, 'metadata', async () => ({
    version: '1',
    canEdit: true,
    canComment: true,
    canCopy: true,
  }));
  const paragraph = { elements: [{ textRun: { content: 'Hi\n' } }] };
  const body = { content: [{ startIndex: 1, endIndex: 4, paragraph }] };
  t.mock.method(client, 'get', async (documentId: string) => ({
    documentId,
    revisionId: 'r1',
    tabs: [{ tabProperties: { tabId: 't.2' }, documentTab: { body } }],
  }));
  assert.equal(registry.current(draft)?.provider, 'github');
  const link = registry.resolve(googleUrl);
  assert.ok(link);
  assert.deepEqual(await link.open(context), { kind: 'live' });
  assert.deepEqual(registry.current(draft), {
    url: googleUrl,
    provider: 'google-docs',
  });
  const flush = t.mock.method(session, 'flush');
  assert.ok(await registry.googleDocs.save());
  assert.equal(flush.mock.callCount(), 1);
  assert.ok(session.close());
  assert.equal(registry.current(draft)?.url, githubUrl);
});

test('a private link waits for authorization, reuses the connection and resumes the local draft after disconnect', async (t) => {
  const { github } = createIntegrations();
  const link = github.resolve(raw + '?token=never-forward#L1');
  assert.ok(link);
  const token = 'github_pat_local';
  const source = '# Private draft\r\n';
  const requests = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, init: RequestInit) => {
      const auth = new Headers(init.headers).get('Authorization');
      if (url === raw) {
        assert.equal(auth, null);
        return new Response(null, { status: 404 });
      }
      assert.equal(auth, 'Bearer ' + token);
      const address = new URL(url);
      assert.equal(address.origin, 'https://api.github.com');
      assert.equal(init.method, 'GET');
      if (address.pathname === '/user')
        return Response.json({ login: 'writer' });
      if (address.pathname.endsWith('/heads/main'))
        return Response.json([{ ref: 'refs/heads/main' }]);
      if (address.pathname.endsWith('/tags/main')) return Response.json([]);
      assert.equal(
        address.pathname + address.search,
        '/repos/example/docs/contents/README.md?ref=main'
      );
      return Response.json({
        type: 'file',
        path: 'README.md',
        sha: 'a'.repeat(40),
        size: Buffer.byteLength(source),
        encoding: 'base64',
        content: Buffer.from(source).toString('base64'),
      });
    }
  );
  const step = await link.open(context);
  assert.equal(step.kind, 'authorize');
  assert.equal(requests.mock.callCount(), 1);
  await assert.rejects(step.proceed(AbortSignal.abort()), {
    name: 'AbortError',
  });
  assert.equal(requests.mock.callCount(), 1);
  await github.connect({ signal, token, access: 'private' });
  const result = await step.proceed(signal);
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.githubUrl, githubUrl);
  assert.equal(result.doc.githubAccess, 'private');
  assert.equal(result.doc.githubSource, source);
  assert.equal(github.loginFor(result.doc.githubAccess), 'writer');
  assert.ok(!JSON.stringify(result.doc).includes(token));
  assert.equal((await link.open(context)).kind, 'draft');
  github.disconnect();
  assert.equal(github.loginFor('private'), undefined);
  const count = requests.mock.callCount();
  assert.deepEqual(await link.open({ drafts: [result.doc], signal }), {
    kind: 'resume',
    id: result.doc.id,
  });
  assert.equal(requests.mock.callCount(), count);
});

test('denied private reads can switch accounts, and rate limits never prompt for broader access', async (t) => {
  const { github } = createIntegrations();
  const link = github.resolve(githubUrl);
  assert.ok(link);
  const requests = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 404 })
  );
  requests.mock.mockImplementationOnce(async () =>
    Response.json({ login: 'reader' })
  );
  await github.connect({ signal, token: 'github_pat_read' });
  const denied = await link.open(context);
  assert.equal(denied.kind, 'authorize');
  assert.match(denied.message, /@reader/);
  requests.mock.mockImplementationOnce(
    async () => new Response(null, { status: 401 })
  );
  const expired = await denied.proceed(signal);
  assert.equal(expired.kind, 'authorize');
  assert.equal(expired.message, githubCommitErrors.auth);
  assert.equal(github.connected, false);
  requests.mock.mockImplementationOnce(
    async () =>
      new Response(null, {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      })
  );
  await assert.rejects(link.open(context), { message: githubErrors.limit });
  requests.mock.mockImplementationOnce(
    async () => new Response(null, { status: 503 })
  );
  await assert.rejects(link.open(context), {
    message: githubErrors.unavailable,
  });
});

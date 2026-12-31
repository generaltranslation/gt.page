import assert from 'node:assert/strict';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fixLimits } from '../../page/src/editor/fixLimits.ts';
import type { FixIssue } from '../../page/src/editor/fixes.ts';
import { appOrigin, companionOrigin } from '../../page/src/library/platform.ts';
import {
  ChatGPTLoginError,
  ChatGPTRefreshError,
  type Credentials,
} from '../../page/src/remix/chatgpt-auth.server.ts';
import { ChatGPTError } from '../../page/src/remix/chatgpt-edit.server.ts';
import { chatAuthErrors } from '../../page/src/remix/errors.ts';
import { createChatGPT } from '../src/chatgpt.ts';
import { createHost } from '../src/host.ts';

type Provider = NonNullable<Parameters<typeof createChatGPT>[3]>;

function request(action: string, extra = {}, origin = appOrigin) {
  return new Request(appOrigin + '/chatgpt', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...extra }),
  });
}

function setup(t: TestContext, keychainIdentity?: string) {
  const directory = mkdtempSync(join(tmpdir(), 'gt-page-auth-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // Substitute an opaque handle for the OS keychain.
  const vault = new Map<string, string>();
  const storage = {
    directory,
    keychainIdentity,
    safeStorage: {
      isAsyncEncryptionAvailable: t.mock.fn(async () => true),
      async encryptStringAsync(value: string) {
        const key = crypto.randomUUID();
        vault.set(key, value);
        return Buffer.from(key);
      },
      decryptStringAsync: t.mock.fn(async (buffer: Buffer) => {
        return {
          result: vault.get(buffer.toString())!,
          shouldReEncrypt: false,
        };
      }),
    },
  };
  const credentials: Credentials = {
    clientId: 'oaiapp_local',
    subject: 'private-subject',
    email: 'user@example.com',
    idToken: 'private-id',
    accessToken: 'private-access',
    refreshToken: 'private-refresh',
    scopes: ['resource.invoke', 'chatgpt.tokens.use.direct'],
    expiresAt: Date.now() + 3600_000,
  };
  const models = [
    { id: 'fast', name: 'Fast' },
    { id: 'standard', name: 'Standard', default: true },
  ];
  const api = {
    finishLogin: t.mock.fn<Provider['finishLogin']>(
      async (pending, _, register) => {
        if (!pending.clientId) await register?.(credentials.clientId);
        return { ...credentials };
      }
    ),
    refreshLogin: t.mock.fn<Provider['refreshLogin']>(async (current) => ({
      ...current,
      accessToken: 'private-renewed',
      refreshToken: 'private-rotated',
      expiresAt: Date.now() + 3600_000,
    })),
    revokeLogin: t.mock.fn<Provider['revokeLogin']>(async () => true),
    listModels: t.mock.fn<Provider['listModels']>(async () => models),
    suggestFixes: t.mock.fn<Provider['suggestFixes']>(async () => [
      { id: 0, replacement: 'Be clear.' },
    ]),
  };
  const listen = t.mock.fn(async () => {});
  const open = t.mock.fn(async (_url: string) => {});
  const start = () => createChatGPT(storage, open, listen, api);
  let service = start();
  async function send(action: string, extra = {}, status = 200) {
    const response = await service.handle(request(action, extra));
    const data = await response.json();
    assert.doesNotMatch(
      JSON.stringify(data),
      /private-|callback-code|auth\.openai\.com/
    );
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  async function login(newAccount?: boolean) {
    assert.equal((await send('login', { newAccount })).pending, true);
    const url = new URL(open.mock.calls.at(-1)!.arguments[0]);
    assert.equal(url.origin, 'https://auth.openai.com');
    assert.equal(
      url.searchParams.get('redirect_uri'),
      companionOrigin + '/auth/callback'
    );
    return url.searchParams;
  }
  async function callback(state: string, status = 200) {
    const params = new URLSearchParams({ state, code: 'callback-code' });
    const result = await service.callback(
      new Request(companionOrigin + '/auth/callback?' + params, {
        headers: { host: new URL(companionOrigin).host },
      })
    );
    assert.equal(result.status, status);
    const page = await result.text();
    assert.doesNotMatch(page, /private-|callback-code|user@example/);
    if (status === 200) {
      assert.ok(!page.includes(state));
      assert.match(page, /history\.replaceState.*window\.close/);
      const policy = result.headers.get('content-security-policy')!;
      assert.match(policy, /default-src 'none'/);
      const nonce = page.match(/<script nonce="([^"]+)"/)?.[1];
      assert.ok(nonce);
      assert.ok(policy.includes(`script-src 'nonce-${nonce}'`));
      assert.ok(page.includes(`nonce="${nonce}" src="/connection-art.js"`));
      assert.match(page, /<link rel="stylesheet" href="\/connection\.css">/);
      assert.match(policy, /style-src 'self'(?:;|$)/);
      assert.doesNotMatch(policy, /unsafe-inline/);
    }
    return page;
  }
  return {
    credentials,
    storage,
    api,
    login,
    open,
    listen,
    send,
    callback,
    async connect() {
      await callback((await login()).get('state')!);
      await send('settings', { enabled: true, model: '' });
    },
    reload() {
      service.close();
    },
    restart() {
      service.close();
      service = start();
    },
    stored() {
      const path = join(directory, 'chatgpt.enc');
      if (process.platform !== 'win32')
        assert.equal(statSync(path).mode & 0o777, 0o600);
      const file = readFileSync(path, 'utf8');
      assert.doesNotMatch(file, /private-|user@example/);
      return vault.get(file)!;
    },
  };
}

const batch = { requestId: 'draft', issues: [{ text: 'Sample passage' }] };

test('macOS waits for the user before unlocking older profiles or a different build', async (t) => {
  const { storage, send, restart, connect, stored } = setup(t, 'local:one');
  const decrypt = storage.safeStorage.decryptStringAsync.mock;
  const startup = () => send('status', { startup: true });
  assert.equal((await startup()).connected, false);
  assert.equal(
    storage.safeStorage.isAsyncEncryptionAvailable.mock.callCount(),
    0
  );
  await connect();
  const original = stored();
  const hint = join(storage.directory, 'chatgpt.startup');
  assert.equal(readFileSync(hint, 'utf8'), 'active:local:one');
  storage.keychainIdentity = 'team:AB01234567';
  restart();
  assert.deepEqual(await startup(), {
    deferred: true,
    connected: true,
    enabled: false,
    pending: false,
    model: '',
  });
  rmSync(hint);
  restart();
  assert.equal((await startup()).deferred, true);
  assert.equal(decrypt.callCount(), 0);
  assert.equal((await send('status')).enabled, true);
  assert.equal(decrypt.callCount(), 1);
  assert.equal(stored(), original);
  restart();
  assert.equal((await startup()).enabled, true);
  assert.equal(decrypt.callCount(), 2);
  assert.equal(readFileSync(hint, 'utf8'), 'active:team:AB01234567');
});

test('paused and signed-out accounts skip the Keychain, even after a failed access', async (t) => {
  const { storage, send, restart, connect, stored, api } = setup(
    t,
    'team:AB01234567'
  );
  const decrypt = storage.safeStorage.decryptStringAsync.mock;
  const startup = () => send('status', { startup: true });
  await connect();
  await send('settings', { enabled: false, model: '' });
  restart();
  assert.deepEqual(await startup(), {
    deferred: true,
    connected: true,
    enabled: false,
    pending: false,
    model: '',
  });
  assert.equal(decrypt.callCount(), 0);
  // Even if a stale hint asks for automatic fixes, the encrypted preference wins.
  writeFileSync(
    join(storage.directory, 'chatgpt.startup'),
    'active:team:AB01234567'
  );
  assert.equal((await startup()).enabled, false);
  await send('fixes', batch, 401);
  assert.equal(api.suggestFixes.mock.callCount(), 0);
  await send('settings', { enabled: true, model: '' });
  restart();
  const original = stored();
  decrypt.mockImplementationOnce(async () => {
    throw new Error('Denied');
  });
  await send('status', { startup: true }, 502);
  restart();
  assert.equal((await startup()).deferred, true);
  assert.equal(decrypt.callCount(), 2);
  assert.equal(stored(), original);
  assert.equal((await send('status')).enabled, true);
  await send('logout');
  restart();
  assert.deepEqual(await startup(), {
    deferred: true,
    connected: false,
    enabled: false,
    pending: false,
    model: '',
  });
  assert.equal(decrypt.callCount(), 3);
  assert.equal((await send('status')).savedEmail, 'user@example.com');
});

test('only the desktop origin may request a connection, and automatic fixes require consent', async (t) => {
  const { storage, open, send, listen } = setup(t);
  const host = createHost('.', open, storage);
  t.after(() => host.close());
  for (const origin of [companionOrigin, 'https://gt.page', 'null']) {
    const res = await host.handle(request('login', {}, origin));
    assert.equal(res.status, 403);
  }
  await send('login', { enabled: true }, 400);
  await send('login', { enabled: false }, 400);
  await send('fixes', batch, 401);
  storage.safeStorage.isAsyncEncryptionAvailable.mock.mockImplementation(
    async () => false
  );
  assert.match((await send('login', {}, 502)).error, /secure storage/);
  assert.equal(open.mock.callCount(), 0);
  assert.equal(listen.mock.callCount(), 0);
});

test('OAuth is single use, revocable, and reuses the saved registration and host ID', async (t) => {
  const { login, send, api, callback, restart, stored } = setup(t);
  const first = await login();
  assert.equal(first.get('client_id'), 'dynamic_agent_client');
  const state = first.get('state')!;
  await callback('wrong', 400);
  await send('cancel');
  await callback(state, 400);
  assert.equal(api.finishLogin.mock.callCount(), 0);
  const retry = (await login()).get('state')!;
  const page = await callback(retry);
  assert.match(page, /<h1>ChatGPT connected<\/h1>/);
  assert.match(page, /You can close this tab safely\./);
  assert.match(page, /action="\/return".*>Return to GT Page<svg/);
  await callback(retry, 400);
  assert.equal(api.finishLogin.mock.callCount(), 1);
  assert.match(stored(), /private-refresh/);
  restart();
  assert.deepEqual(await send('status'), {
    enabled: false,
    connected: true,
    pending: false,
    model: '',
    email: 'user@example.com',
  });
  await send('fixes', batch, 401);
  assert.equal(api.suggestFixes.mock.callCount(), 0);
  assert.equal((await send('logout')).savedEmail, 'user@example.com');
  assert.equal(api.revokeLogin.mock.callCount(), 1);
  assert.doesNotMatch(stored(), /private-(access|refresh|id)/);
  restart();
  const again = await login();
  assert.equal(again.get('client_id'), 'oaiapp_local');
  assert.equal(again.get('ext_agent_host_id'), first.get('ext_agent_host_id'));
  await send('cancel');
  assert.equal((await login(true)).get('client_id'), 'dynamic_agent_client');
});

test('consent failures retain just the issued registration and disable requests', async (t) => {
  const { api, callback, send, stored, login, restart } = setup(t);
  api.finishLogin.mock.mockImplementationOnce(async (_, __, register) => {
    await register?.('oaiapp_issued');
    throw new ChatGPTLoginError(chatAuthErrors.plan);
  });
  const page = await callback((await login()).get('state')!);
  assert.match(page, /<h1>ChatGPT didn’t connect<\/h1>/);
  assert.match(page, /try again in GT Page/);
  assert.equal((await send('status')).notice, chatAuthErrors.plan);
  assert.doesNotMatch(stored(), /private-/);
  await send('fixes', batch, 401);
  restart();
  const retry = await login();
  assert.equal(retry.get('client_id'), 'oaiapp_issued');
  assert.equal(retry.get('prompt'), 'consent');
});

test('a stored session without the plan permission cannot make requests', async (t) => {
  const { credentials, api, connect, restart, send, login } = setup(t);
  credentials.scopes = ['openid', 'resource.invoke'];
  await connect();
  restart();
  await send('fixes', batch, 401);
  assert.equal(api.listModels.mock.callCount(), 0);
  assert.equal(api.suggestFixes.mock.callCount(), 0);
  assert.equal((await login()).get('prompt'), 'consent');
});

test('fixes use the discovered model or the saved override and keep text out of credentials', async (t) => {
  const { api, connect, send, stored, restart } = setup(t);
  await connect();
  assert.deepEqual((await send('fixes', batch)).fixes, [
    { id: 0, replacement: 'Be clear.' },
  ]);
  assert.equal(api.suggestFixes.mock.calls[0]!.arguments[1], 'standard');
  await send('fixes', batch);
  assert.equal(api.listModels.mock.callCount(), 1);
  await send('settings', { enabled: true, model: 'unknown' }, 400);
  await send('settings', { enabled: true, model: 'fast' });
  assert.doesNotMatch(stored(), /Sample passage|Be clear/);
  restart();
  await send('fixes', batch);
  assert.equal(api.suggestFixes.mock.calls[2]!.arguments[1], 'fast');
  await send('settings', { enabled: false, model: '' });
  restart();
  assert.equal((await send('status')).enabled, false);
  await send('fixes', batch, 401);
  assert.equal((await send('models')).defaultModel, 'standard');
  assert.equal(api.suggestFixes.mock.callCount(), 3);
});

test('fixes and reviews default to the latest Sol unless a model is saved', async (t) => {
  const { api, connect, send, restart } = setup(t);
  const luna = 'gpt-6-luna';
  const sol = 'gpt-6.2-sol';
  api.listModels.mock.mockImplementation(async () => [
    { id: 'gpt-6.3-astra', name: 'GPT-6.3-Astra', default: true },
    { id: 'gpt-6.1-sol', name: 'GPT-6.1-Sol' },
    { id: sol, name: 'GPT-6.2-Sol' },
    { id: luna, name: 'GPT-6-Luna' },
  ]);
  const issue = {
    id: 0,
    type: 'english.complex',
    text: 'utilize',
    before: 'We ',
    after: ' a pencil.',
  };
  const propose = () => send('fixes', { requestId: 'draft', issues: [issue] });
  await connect();
  assert.equal((await send('models')).defaultModel, sol);
  await propose();
  await send('fixes', {
    requestId: 'review',
    issues: [{ ...issue, review: { replacement: 'use', problems: [] } }],
  });
  await send('settings', { enabled: true, model: luna });
  restart();
  assert.equal((await send('status')).model, luna);
  await propose();
  await send('settings', { enabled: true, model: '' });
  restart();
  await propose();
  assert.deepEqual(
    api.suggestFixes.mock.calls.map((call) => call.arguments[1]),
    [sol, sol, luna, sol]
  );
});

const config = '[[10,14],[]]';
const passage: FixIssue = {
  id: 0,
  type: 'english.intensifier',
  text: 'very',
  before: 'A ',
  after: ' small bridge.',
};
const rewrite = { original: 'very small', replacement: 'tiny' };
const reviewBatch = {
  requestId: 'review',
  config,
  issues: [{ ...passage, review: { ...rewrite, problems: [] } }],
};
const query = { config, issues: [passage] };
const approval = { id: 0, ...rewrite, approved: true };

async function atCapacity(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  const account = setup(t);
  const { api, connect, send } = account;
  await connect();
  await send('models');
  // A rejected batch must not consume a call. A completed review must.
  await send('fixes', { ...reviewBatch, config: '' }, 400);
  api.suggestFixes.mock.mockImplementationOnce(async () => [approval]);
  await send('fixes', reviewBatch);
  t.mock.timers.tick(10_000);
  for (let i = 1; i < fixLimits.callsPerMinute; i++)
    await send('fixes', { ...query, requestId: 'draft-' + i });
  assert.equal(api.suggestFixes.mock.callCount(), fixLimits.callsPerMinute);
  return account;
}

test('drafts and reviews share a rolling minute across reloads while cached fixes and settings stay available', async (t) => {
  const { api, send, reload } = await atCapacity(t);
  const calls = api.suggestFixes.mock;
  reload();
  const queued = send('fixes', reviewBatch);
  await setImmediate();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [approval] });
  assert.equal((await send('status')).enabled, true);
  assert.equal((await send('models')).defaultModel, 'standard');
  t.mock.timers.tick(49_999);
  await setImmediate();
  assert.equal(calls.callCount(), fixLimits.callsPerMinute);
  t.mock.timers.tick(1);
  await queued;
  assert.equal(calls.callCount(), fixLimits.callsPerMinute + 1);

  // At 60s just the first call has expired. The next slot opens at 70s.
  const retry = send('fixes', { ...query, requestId: 'retry' });
  await setImmediate();
  t.mock.timers.tick(9_999);
  await setImmediate();
  assert.equal(calls.callCount(), fixLimits.callsPerMinute + 1);
  t.mock.timers.tick(1);
  await retry;
  assert.equal(calls.callCount(), fixLimits.callsPerMinute + 2);
});

test('cancelled waits do not consume a slot or start the provider timeout', async (t) => {
  const { api, send, reload } = await atCapacity(t);
  const timeout = t.mock.method(AbortSignal, 'timeout');
  for (const action of ['stop', 'settings', 'reload']) {
    const waiting = send('fixes', batch, 408);
    await setImmediate();
    if (action === 'reload') reload();
    else
      await send(action, { requestId: 'draft', model: 'fast', enabled: true });
    await waiting;
    assert.equal(api.suggestFixes.mock.callCount(), fixLimits.callsPerMinute);
  }
  const ready = send('fixes', batch);
  await setImmediate();
  assert.equal(timeout.mock.callCount(), 0);
  t.mock.timers.tick(50_000);
  await ready;
  assert.equal(timeout.mock.calls[0]!.arguments[0], 120_000);
  assert.equal(api.suggestFixes.mock.callCount(), fixLimits.callsPerMinute + 1);
});

test('cached fixes survive restart, match the passage and grading settings, and need no network', async (t) => {
  const { api, connect, send, restart, credentials } = setup(t);
  const skip = { ...passage, id: 1, after: ' high stakes.' };
  const cut = { ...passage, id: 2, after: ' high wall.' };
  const issues = [passage, skip, cut];
  await connect();
  api.suggestFixes.mock.mockImplementationOnce(async () => [
    { id: 0, ...rewrite },
    { id: 1, replacement: null },
    { id: 2, replacement: '' },
  ]);
  await send('fixes', { requestId: 'draft', issues, config });
  // Only an explicit no-suggestion result is final at the draft stage.
  assert.deepEqual(await send('cachedFixes', { issues, config }), {
    fixes: [{ id: 1, replacement: null }],
  });
  api.suggestFixes.mock.mockImplementationOnce(async () => [
    approval,
    { id: 1, replacement: '', approved: true },
  ]);
  await send('fixes', {
    ...reviewBatch,
    issues: [
      ...reviewBatch.issues,
      { ...cut, id: 1, review: { replacement: '', problems: [] } },
    ],
  });

  restart();
  t.mock.timers.enable({ apis: ['Date'], now: credentials.expiresAt + 1 });
  async function offline(): Promise<never> {
    throw new Error('Offline');
  }
  api.listModels.mock.mockImplementation(offline);
  api.refreshLogin.mock.mockImplementation(offline);
  api.suggestFixes.mock.mockImplementation(offline);
  const lookup = [
    { ...cut, id: 0 },
    { ...passage, id: 1, before: 'The ' },
    { ...skip, id: 2 },
    { ...passage, id: 3, text: 'really' },
    { ...passage, id: 4 },
    { ...passage, id: 5, type: 'english.adverb' },
    { ...passage, id: 6, sentenceKey: 12345 },
  ];
  assert.deepEqual(await send('cachedFixes', { issues: lookup, config }), {
    fixes: [
      { id: 0, replacement: '', approved: true },
      { id: 2, replacement: null },
      { ...approval, id: 4 },
    ],
  });
  assert.deepEqual(
    await send('cachedFixes', { issues, config: '[[8,12],[]]' }),
    { fixes: [] }
  );
  assert.equal(api.refreshLogin.mock.callCount(), 0);
  assert.equal(api.listModels.mock.callCount(), 1);
  assert.equal(api.suggestFixes.mock.callCount(), 2);
});

test('incomplete reviews, mismatched approvals and failed requests never become cache hits', async (t) => {
  const { api, connect, send, restart } = setup(t);
  await connect();
  for (const reply of [
    { id: 0, replacement: null, approved: false },
    { ...approval, approved: false, replacement: 'little' },
    { ...approval, replacement: 'little' },
    { ...approval, original: undefined },
  ]) {
    api.suggestFixes.mock.mockImplementationOnce(async () => [reply]);
    await send('fixes', reviewBatch);
    assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
  }
  api.suggestFixes.mock.mockImplementationOnce(async () => [approval]);
  await send('fixes', {
    ...reviewBatch,
    issues: [{ ...passage, review: { ...rewrite, problems: [passage.type] } }],
  });
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
  const copied = 'small bridge';
  api.suggestFixes.mock.mockImplementationOnce(async () => [
    { id: 0, approved: true, replacement: copied },
  ]);
  await send('fixes', {
    ...reviewBatch,
    issues: [{ ...passage, review: { replacement: copied, problems: [] } }],
  });
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
  api.suggestFixes.mock.mockImplementationOnce(async () => {
    throw new Error('Offline');
  });
  await send('fixes', reviewBatch, 502);
  restart();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
  api.suggestFixes.mock.mockImplementationOnce(async () => {
    throw new ChatGPTError(chatAuthErrors.disconnected, 401);
  });
  await send('fixes', reviewBatch, 401);
  await connect();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
});

test('an explicit review decline is a completed decision across restarts', async (t) => {
  const { api, connect, send, restart } = setup(t);
  await connect();
  api.suggestFixes.mock.mockImplementationOnce(async () => [
    { id: 0, approved: false, declined: true, replacement: null },
  ]);
  await send('fixes', reviewBatch);
  restart();
  assert.deepEqual(await send('cachedFixes', query), {
    fixes: [{ id: 0, replacement: null }],
  });
});

test('a rejection caused by another paragraph context preserves the original approval', async (t) => {
  const { api, connect, send, restart } = setup(t);
  await connect();
  api.suggestFixes.mock.mockImplementationOnce(async () => [approval]);
  await send('fixes', reviewBatch);
  api.suggestFixes.mock.mockImplementationOnce(async () => [
    { id: 0, approved: false, declined: true, replacement: null },
  ]);
  await send('fixes', {
    ...reviewBatch,
    issues: [
      { ...passage, review: { ...rewrite, problems: ['difficulty.hard'] } },
    ],
  });
  restart();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [approval] });
});

test('an approval arriving after cancellation cannot populate the cache', async (t) => {
  const { api, connect, send, restart } = setup(t);
  await connect();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  api.suggestFixes.mock.mockImplementationOnce(async (_, __, ___, signal) => {
    started();
    await new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve())
    );
    return [approval];
  });
  const pending = send('fixes', reviewBatch, 408);
  await ready;
  await send('stop', { requestId: reviewBatch.requestId });
  await pending;
  restart();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
});

test('a model switch, pause or sign-out prevents access to previous fixes', async (t) => {
  const { api, connect, send, restart } = setup(t);
  api.suggestFixes.mock.mockImplementation(async () => [approval]);
  await connect();
  await send('fixes', reviewBatch);
  assert.deepEqual(await send('cachedFixes', query), { fixes: [approval] });
  await send('settings', { enabled: true, model: 'fast' });
  restart();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
  await send('fixes', reviewBatch);
  assert.deepEqual(await send('cachedFixes', query), { fixes: [approval] });
  await send('settings', { enabled: false, model: 'fast' });
  restart();
  await send('cachedFixes', query, 401);
  await send('settings', { enabled: true, model: 'fast' });
  await send('fixes', reviewBatch);
  await send('logout');
  restart();
  await send('cachedFixes', query, 401);
  await connect();
  assert.deepEqual(await send('cachedFixes', query), { fixes: [] });
});

test('refreshes are serialized and sign-out revokes the latest refresh token', async (t) => {
  const { credentials, api, send, connect, restart } = setup(t);
  credentials.expiresAt = 1;
  await connect();
  await Promise.all([send('models'), send('fixes', batch)]);
  assert.equal(api.refreshLogin.mock.callCount(), 1);
  assert.equal(api.suggestFixes.mock.calls[0]!.arguments[0], 'private-renewed');
  restart();
  api.revokeLogin.mock.mockImplementationOnce(async () => false);
  assert.match((await send('logout')).notice, /couldn’t confirm/);
  assert.equal(
    api.revokeLogin.mock.calls[0]!.arguments[0].refreshToken,
    'private-rotated'
  );
  assert.equal((await send('status')).connected, false);
});

test('pausing fixes leaves the ChatGPT account available for other requests', async (t) => {
  const { credentials, api, connect, send, restart } = setup(
    t,
    'team:AB01234567'
  );
  credentials.expiresAt = 1;
  await connect();
  await send('settings', { enabled: false, model: '' });
  restart();
  assert.equal((await send('status', { startup: true })).deferred, true);
  await send('fixes', batch, 401);
  assert.equal(api.refreshLogin.mock.callCount(), 0);
  assert.equal((await send('models')).defaultModel, 'standard');
  assert.equal(api.refreshLogin.mock.callCount(), 1);
  const account = await send('status');
  assert.equal(account.connected, true);
  assert.equal(account.enabled, false);
  await send('fixes', batch, 401);
  assert.equal(api.suggestFixes.mock.callCount(), 0);
});

test('temporary errors preserve access but revoked credentials are discarded', async (t) => {
  const { credentials, api, send, connect, stored } = setup(t);
  credentials.expiresAt = 1;
  await connect();
  api.refreshLogin.mock.mockImplementationOnce(async () => {
    throw Error(credentials.refreshToken);
  });
  await send('models', {}, 502);
  assert.equal((await send('status')).connected, true);
  api.refreshLogin.mock.mockImplementationOnce(async () => {
    throw new ChatGPTRefreshError(chatAuthErrors.renew);
  });
  await send('models', {}, 401);
  assert.doesNotMatch(stored(), /private-access/);
  await connect();
  api.suggestFixes.mock.mockImplementationOnce(async () => {
    throw new ChatGPTError(chatAuthErrors.disconnected, 401);
  });
  await send('fixes', batch, 401);
  assert.equal((await send('status')).connected, false);
});

test('only the matching stop, a settings change or sign-out can interrupt an active fix', async (t) => {
  const { api, send, connect } = setup(t);
  await connect();
  for (const action of ['stop', 'settings', 'logout']) {
    let started!: (signal: AbortSignal) => void;
    const ready = new Promise<AbortSignal>((resolve) => {
      started = resolve;
    });
    api.suggestFixes.mock.mockImplementationOnce(async (_, __, ___, signal) => {
      started(signal);
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve())
      );
      return [];
    });
    const running = send('fixes', batch, 408);
    const signal = await ready;
    await send('stop', { requestId: 'another' });
    assert.equal(signal.aborted, false);
    await send(action, { requestId: 'draft', model: 'fast', enabled: true });
    assert.ok(signal.aborted);
    await running;
  }
});

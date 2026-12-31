import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createGoogleBridge } from '../src/library/googleBridge.server.ts';
import { GoogleClient, GoogleError } from '../src/library/googleClient.ts';
import {
  sealResult,
  type GoogleTask,
} from '../src/library/googleAuthorization.ts';
import { companionOrigin } from '../src/library/platform.ts';

const config = { clientId: 'client', appId: '123', apiKey: 'picker-key' };
const desktopClientId = '123-native.apps.googleusercontent.com';
const scope = 'https://www.googleapis.com/auth/drive.file';
const redirectUri = companionOrigin + '/google/callback';
const grant = {
  access_token: 'temporary',
  token_type: 'Bearer',
  expires_in: 3600,
  refresh_token: 'never-stored',
  scope,
};
const session = { value: 'temporary', expires: Date.now() + 3600000 };

function request(path: string, input: object, signal?: AbortSignal) {
  return new Request('gtpage://app/google/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setup() {
  let link = deferred<string>();
  const bridge = createGoogleBridge(async (url) => link.resolve(url));
  function browser(
    path: string,
    data: object,
    headers?: Record<string, string>
  ) {
    return bridge.browser(
      new Request(companionOrigin + '/google/' + path, {
        method: 'POST',
        headers: {
          host: new URL(companionOrigin).host,
          origin: companionOrigin,
          'content-type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(data),
      })
    );
  }
  async function launch() {
    const url = new URL(await link.promise);
    link = deferred<string>();
    return url;
  }
  async function next() {
    const url = await launch();
    assert.equal(url.origin + url.pathname, companionOrigin + '/google.html');
    assert.equal(url.search, '');
    assert.match(url.hash, /^#[a-f0-9]{64}$/);
    return { claim: url.hash.slice(1) };
  }
  async function start() {
    const response = await browser('claim', await next());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const result: { key: JsonWebKey; task: GoogleTask } = await response.json();
    return result;
  }
  function callback(
    url: URL,
    result: string,
    host = new URL(companionOrigin).host
  ) {
    const state = url.searchParams.get('state');
    return bridge.callback(
      new Request(redirectUri + '?state=' + state + '&' + result, {
        headers: { host },
      })
    );
  }
  return { bridge, browser, next, start, launch, callback };
}

test('desktop builds default to GT Page’s native Google sign-in without a web client or Picker key', async (t) => {
  const { bridge, launch, callback } = setup();
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options: RequestInit) => {
      if (path.startsWith('/google/'))
        return bridge.app(new Request('gtpage://app' + path, options));
      assert.equal(path, 'https://oauth2.googleapis.com/token');
      return Response.json(grant);
    }
  );
  const client = new GoogleClient(undefined, true);
  assert.ok(client.configured);
  assert.equal(new GoogleClient(undefined, false).configured, false);
  const attempt = client.connect();
  const url = await launch();
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.match(
    url.searchParams.get('client_id')!,
    /^282157146365-[a-z0-9]+\.apps\.googleusercontent\.com$/
  );
  assert.equal(url.searchParams.get('redirect_uri'), redirectUri);
  await callback(url, 'code=fixture');
  assert.ok(await attempt);
  await assert.rejects(client.pick(), new GoogleError('setup'));
});

test('a Desktop OAuth client opens Google directly and exchanges a one-use PKCE code in the app', async (t) => {
  const { bridge, browser, launch, callback, start } = setup();
  const exchanges: Request[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options: RequestInit) => {
      if (path.startsWith('/google/'))
        return bridge.app(new Request('gtpage://app' + path, options));
      exchanges.push(new Request(path, options));
      return Response.json(grant);
    }
  );
  const client = new GoogleClient(
    { ...config, clientId: '', desktopClientId },
    true
  );
  const connecting = client.connect();
  const url = await launch();
  assert.equal(
    url.origin + url.pathname,
    'https://accounts.google.com/o/oauth2/v2/auth'
  );
  const params = url.searchParams;
  assert.equal(params.get('client_id'), desktopClientId);
  assert.equal(params.get('response_type'), 'code');
  assert.equal(params.get('scope'), scope);
  assert.equal(params.get('redirect_uri'), redirectUri);
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.match(params.get('state')!, /^[a-f0-9]{64}$/);
  assert.equal(params.has('code_verifier'), false);
  const wrong = new URL(url);
  wrong.searchParams.set('state', 'wrong');
  const code = 'code=only-once';
  assert.equal((await callback(wrong, code)).status, 403);
  assert.equal((await callback(url, code + '&state=again')).status, 403);
  assert.equal((await callback(url, code, 'example.org')).status, 403);
  assert.equal(
    (await browser('claim', { claim: params.get('state') })).status,
    410
  );
  assert.equal(exchanges.length, 0);
  const response = await callback(url, code);
  const html = await response.text();
  assert.match(html, /Google Docs connected/);
  assert.doesNotMatch(html, /only-once|temporary|never-stored/);
  assert.equal((await callback(url, code)).status, 403);
  assert.ok(await connecting);
  assert.equal(exchanges.length, 1);
  const exchange = exchanges[0]!;
  assert.equal(exchange.url, 'https://oauth2.googleapis.com/token');
  assert.equal(exchange.method, 'POST');
  assert.equal(exchange.redirect, 'error');
  const body = new URLSearchParams(await exchange.text());
  assert.equal(body.get('client_id'), desktopClientId);
  assert.equal(body.get('code'), 'only-once');
  assert.equal(body.get('redirect_uri'), redirectUri);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.has('client_secret'), false);
  assert.equal(
    createHash('sha256').update(body.get('code_verifier')!).digest('base64url'),
    params.get('code_challenge')
  );
  const picking = client.pick();
  const { task, key } = await start();
  assert.equal(task.session?.value, 'temporary');
  assert.doesNotMatch(JSON.stringify(task), /never-stored|only-once/);
  await browser(
    'finish',
    await sealResult(key, { session: task.session, id: 'chosen' })
  );
  assert.equal(await picking, 'chosen');
});

test('native Google sign-in can continue directly to Picker in the same browser tab', async (t) => {
  const { bridge, browser, launch, callback } = setup();
  t.mock.method(globalThis, 'fetch', async () => Response.json(grant));
  const pending = bridge.app(
    request('authorize', { pick: true, id: 'linked', desktopClientId })
  );
  const result = await callback(await launch(), 'code=only-once');
  assert.equal(result.status, 303);
  const url = new URL(result.headers.get('location')!);
  assert.equal(url.origin + url.pathname, companionOrigin + '/google.html');
  assert.match(url.hash, /^#[a-f0-9]{64}$/);
  assert.equal(url.search, '');
  const claim = { claim: url.hash.slice(1) };
  const { task, key } = await (await browser('claim', claim)).json();
  assert.equal((await browser('claim', claim)).status, 410);
  assert.equal(task.id, 'linked');
  assert.equal(task.session?.value, 'temporary');
  await browser(
    'finish',
    await sealResult(key, { session: task.session, id: task.id })
  );
  assert.equal((await (await pending).json()).id, 'linked');
});

test('native Google sign-in rejects bad client IDs, declined access, missing scopes and stale responses', async (t) => {
  const { bridge, launch, callback } = setup();
  const expired = deferred<Response>();
  const exchange = t.mock.method(
    globalThis,
    'fetch',
    async () => expired.promise
  );
  exchange.mock.mockImplementationOnce(async () =>
    Response.json({ ...grant, scope: 'other' })
  );
  const input = { pick: false, desktopClientId };
  const invalid = await bridge.app(
    request('authorize', { ...input, desktopClientId: 'foreign.example.org' })
  );
  assert.equal(invalid.status, 400);
  const denied = bridge.app(request('authorize', input));
  const url = await launch();
  await callback(url, 'error=access_denied');
  assert.deepEqual(await (await denied).json(), {});
  assert.equal(exchange.mock.callCount(), 0);
  const missing = bridge.app(request('authorize', input));
  const retry = await launch();
  assert.notEqual(
    retry.searchParams.get('state'),
    url.searchParams.get('state')
  );
  await callback(retry, 'code=wrong-scope');
  assert.deepEqual(await (await missing).json(), { failure: 'auth' });
  const late = bridge.app(request('authorize', input));
  const latest = await launch();
  const completing = callback(latest, 'code=late');
  assert.equal((await callback(latest, 'code=replay')).status, 403);
  bridge.close();
  expired.resolve(Response.json(grant));
  assert.equal((await completing).status, 410);
  assert.equal((await late).status, 410);
});

test('the desktop browser invitation is bound to loopback, one use and a single app request', async () => {
  const { bridge, browser, next } = setup();
  const pending = bridge.app(request('authorize', { pick: true }));
  const claim = await next();
  const blocked: Record<string, string>[] = [
    { origin: 'https://example.org' },
    { host: 'example.org' },
    { 'x-forwarded-for': '127.0.0.1' },
    { 'content-type': 'text/plain' },
  ];
  for (const headers of blocked) {
    assert.equal((await browser('claim', claim, headers)).status, 403);
  }
  assert.equal((await browser('authorize', { pick: true })).status, 403);
  assert.equal((await browser('claim', { claim: 'wrong' })).status, 410);
  const first = await browser('claim', claim);
  const { key, task } = await first.json();
  assert.deepEqual(task, { pick: true });
  assert.equal((await browser('claim', claim)).status, 410);
  assert.equal((await browser('claim', { claim: '' })).status, 410);
  const payload = { id: 'test-file', session };
  const sealed = await sealResult(key, payload);
  assert.doesNotMatch(JSON.stringify(sealed), /temporary|test-file/);
  assert.equal((await browser('finish', payload)).status, 410);
  assert.equal(
    (
      await browser(
        'finish',
        await sealResult(key, { ...payload, id: '../file' })
      )
    ).status,
    410
  );
  const done = await browser('finish', sealed);
  assert.deepEqual(await done.json(), {});
  const result = await pending;
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), payload);
  assert.equal((await browser('finish', sealed)).status, 410);
});

test('cancelling a native sign-in invalidates its callback even if Electron drops the abort signal', async (t) => {
  const { bridge, launch, callback } = setup();
  const cancelled = deferred<void>();
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options: RequestInit) => {
      assert.ok(path.startsWith('/google/'));
      const response = await bridge.app(
        new Request('gtpage://app' + path, { ...options, signal: undefined })
      );
      if (path === '/google/cancel') cancelled.resolve();
      return response;
    }
  );
  const client = new GoogleClient({ ...config, desktopClientId }, true);
  const controller = new AbortController();
  const signingIn = client.connect(controller.signal);
  const first = await launch();
  await bridge.app(request('cancel', { requestId: crypto.randomUUID() }));
  controller.abort();
  await assert.rejects(signingIn, { name: 'AbortError' });
  await cancelled.promise;
  assert.equal((await callback(first, 'code=stale')).status, 403);
  assert.equal(client.connected, false);
});

test('Google sign-in abort, replacement, launch failure and shutdown discard stale results', async () => {
  const { bridge, browser, start, next } = setup();
  const controller = new AbortController();
  const aborted = bridge.app(
    request('authorize', { pick: false }, controller.signal)
  );
  const stale = await start();
  controller.abort();
  assert.equal((await aborted).status, 410);

  const first = bridge.app(request('authorize', { pick: true }));
  const previous = await next();
  const retry = bridge.app(request('authorize', { pick: false }));
  assert.equal((await first).status, 410);
  assert.equal((await browser('claim', previous)).status, 410);
  const live = await start();
  assert.equal(
    (await browser('finish', await sealResult(stale.key, { session }))).status,
    410
  );
  assert.equal(
    (await browser('finish', await sealResult(live.key, {}))).status,
    200
  );
  assert.deepEqual(await (await retry).json(), {});

  const quit = bridge.app(request('authorize', { pick: false }));
  await next();
  bridge.close();
  assert.equal((await quit).status, 410);
  const blocked = createGoogleBridge(async () => {
    throw new Error('private detail');
  });
  const failure = await blocked.app(request('authorize', { pick: false }));
  assert.equal(failure.status, 410);
  assert.deepEqual(await failure.json(), {});
});

test('desktop picker reuses authorization, supplies the exact linked ID and revokes on disconnect', async (t) => {
  const { bridge, browser, start } = setup();
  const requests: Request[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options: RequestInit) => {
      if (path.startsWith('/google/')) {
        return bridge.app(new Request('gtpage://app' + path, options));
      }
      requests.push(new Request(path, options));
      return Response.json({ revisionId: 'r1' });
    }
  );
  const client = new GoogleClient(config, true);
  await client.prepare();
  assert.equal(requests.length, 0);
  const picking = client.pick();
  const first = await start();
  assert.deepEqual(first.task, { pick: true });
  await browser(
    'finish',
    await sealResult(first.key, { id: 'first', session })
  );
  assert.equal(await picking, 'first');
  assert.equal(client.connected, true);
  assert.doesNotMatch(JSON.stringify(client), /temporary/);
  assert.equal(await client.revision('first'), 'r1');
  assert.equal(requests[0]?.headers.get('authorization'), 'Bearer temporary');

  const more = client.pick(undefined, 'second');
  const second = await start();
  assert.deepEqual(second.task, { pick: true, id: 'second', session });
  await browser(
    'finish',
    await sealResult(second.key, { id: 'second', session })
  );
  assert.equal(await more, 'second');

  await client.disconnect();
  assert.equal(client.connected, false);
  assert.equal(requests[1]?.url, 'https://oauth2.googleapis.com/revoke');
  assert.equal(await requests[1]?.text(), 'token=temporary');
  await assert.rejects(client.revision('first'), new GoogleError('expired'));
});

test('desktop sign-in does not leak errors or restore late access', async (t) => {
  const { bridge, browser, start } = setup();
  t.mock.method(
    globalThis,
    'fetch',
    async (path: string, options: RequestInit) =>
      bridge.app(new Request('gtpage://app' + path, options))
  );
  const client = new GoogleClient(config, true);
  const failed = client.connect();
  const first = await start();
  assert.deepEqual(first.task, { pick: false });
  await browser('finish', await sealResult(first.key, { failure: 'load' }));
  await assert.rejects(failed, new GoogleError('load'));
  const late = client.connect();
  const second = await start();
  await client.disconnect();
  await browser('finish', await sealResult(second.key, { session }));
  await assert.rejects(late, new GoogleError('auth'));
  assert.equal(client.connected, false);
});

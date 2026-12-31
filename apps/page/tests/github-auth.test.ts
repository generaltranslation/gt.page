import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { connectGitHub, githubConfigured } from '../src/library/githubAuth.ts';
import {
  githubCallback,
  githubConfig,
  githubExchange,
  githubStart,
} from '../src/library/githubAuth.server.ts';

const origin = 'https://gt.page';
const client = 'example-app';
const secret = 'example-secret';

function configure(t: TestContext) {
  const env = process.env;
  process.env = {
    ...env,
    GITHUB_CLIENT_ID: client,
    GITHUB_CLIENT_SECRET: secret,
  };
  t.after(() => {
    process.env = env;
  });
}

function post(data: object = {}, sender = origin, target = origin) {
  return new Request(target + '/auth/github/callback', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: sender },
    body: JSON.stringify(data),
  });
}

test('only configured secure origins offer GitHub sign-in', async (t) => {
  configure(t);
  for (const host of [origin, 'http://127.0.0.1:9463']) {
    const response = githubConfig(new Request(host));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { configured: true });
  }
  assert.deepEqual(await githubConfig(new Request('http://gt.page')).json(), {
    configured: false,
  });
  delete process.env.GITHUB_CLIENT_SECRET;
  assert.deepEqual(await githubConfig(post()).json(), { configured: false });
  assert.equal((await githubStart(post())).status, 403);
});

test('GitHub OAuth defaults to public_repo and binds PKCE, state and the registered callback to a short-lived ticket', async (t) => {
  configure(t);
  const { url, ticket } = await (await githubStart(post())).json();
  const authorization = new URL(url);
  const params = authorization.searchParams;
  assert.equal(
    authorization.origin + authorization.pathname,
    'https://github.com/login/oauth/authorize'
  );
  assert.equal(params.get('client_id'), client);
  assert.deepEqual(params.getAll('scope'), ['public_repo']);
  assert.equal(params.get('redirect_uri'), origin + '/auth/github/callback');
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.ok(!url.includes(secret) && !url.includes(ticket));
  const state = params.get('state');
  const code = 'temporary-code';
  const requests: Request[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    return Response.json({
      token_type: 'bearer',
      scope: 'public_repo',
      expires_in: 28800,
      access_token: 'gho_test',
      refresh_token: 'unused',
    });
  });
  const input = { ticket, code, state };
  const other = 'https://other.example';
  assert.equal((await githubStart(post({}, other))).status, 403);
  for (const request of [
    post(input, other),
    post(input, other, other),
    post({ ...input, state: 'mismatch' }),
    post({ ...input, ticket: ticket + 'x' }),
    post({ ...input, code: '' }),
  ])
    assert.ok(!(await githubExchange(request)).ok);
  assert.equal(requests.length, 0);

  const result = await githubExchange(post(input));
  assert.deepEqual(await result.json(), { token: 'gho_test' });
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const req = requests[0]!;
  assert.equal(req.url, 'https://github.com/login/oauth/access_token');
  assert.equal(req.method, 'POST');
  assert.equal(req.redirect, 'error');
  const body = new URLSearchParams(await req.text());
  assert.equal(body.get('client_id'), client);
  assert.equal(body.get('client_secret'), secret);
  assert.equal(body.get('redirect_uri'), params.get('redirect_uri'));
  assert.equal(body.get('code'), code);
  const verifier = body.get('code_verifier')!;
  assert.equal(
    createHash('sha256').update(verifier).digest('base64url'),
    params.get('code_challenge')
  );
  assert.ok(!url.includes(verifier));
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 301_000 });
  assert.equal((await githubExchange(post(input))).status, 400);
  assert.equal(requests.length, 1);
});

test('GitHub requests repo only for explicit private access and binds it to the ticket', async (t) => {
  configure(t);
  for (const access of [null, true, 'repo', 'Private', '', ['private']]) {
    assert.equal((await githubStart(post({ access }))).status, 400);
  }
  assert.equal(
    (await githubStart(post({ access: 'private' }, 'https://other.example')))
      .status,
    403
  );
  const exchange = t.mock.method(globalThis, 'fetch');
  for (const access of ['public', 'private']) {
    const { url, ticket } = await (await githubStart(post({ access }))).json();
    const params = new URL(url).searchParams;
    const expected = access === 'private' ? 'repo' : 'public_repo';
    assert.deepEqual(params.getAll('scope'), [expected]);
    for (const scope of ['repo', 'public_repo', 'repo,gist']) {
      exchange.mock.mockImplementationOnce(async () =>
        Response.json({
          token_type: 'bearer',
          scope,
          access_token: 'gho_example',
          refresh_token: 'unused',
        })
      );
      const result = await githubExchange(
        post({
          ticket,
          state: params.get('state'),
          code: 'code',
          // A caller cannot override a signed-in tab's scope at exchange.
          access: 'private',
          scope: 'repo',
        })
      );
      assert.equal(result.status, scope === expected ? 200 : 400);
      assert.deepEqual(
        await result.json(),
        scope === expected ? { token: 'gho_example' } : null
      );
    }
  }
});

test('OAuth exchange rejects unexpected grants and credentials without returning them to the tab', async (t) => {
  configure(t);
  const { url, ticket } = await (await githubStart(post())).json();
  const state = new URL(url).searchParams.get('state');
  const grant = {
    token_type: 'bearer',
    scope: 'public_repo',
    access_token: 'gho_example',
  };
  const exchange = t.mock.method(globalThis, 'fetch');
  for (const response of [
    { error: 'bad_verification_code' },
    { ...grant, scope: undefined },
    { ...grant, scope: '' },
    { ...grant, scope: 'repo' },
    { ...grant, scope: 'public_repo,gist' },
    { ...grant, scope: 'read:user' },
    { ...grant, token_type: 'basic' },
    { ...grant, access_token: 'ghu_example' },
    { ...grant, access_token: 'gho_invalid token' },
    { ...grant, access_token: 'ghr_refresh' },
  ]) {
    exchange.mock.mockImplementationOnce(async () => Response.json(response));
    const result = await githubExchange(post({ ticket, state, code: 'code' }));
    assert.equal(result.status, 400);
    assert.equal(await result.json(), null);
  }
});

test('popup requires matching origin, window and state and closes on cancellation', async (t) => {
  const { headers } = githubCallback();
  assert.match(
    headers.get('content-security-policy')!,
    /frame-ancestors 'none'/
  );
  assert.equal(headers.get('referrer-policy'), 'no-referrer');
  const controller = new AbortController();
  const { signal } = controller;
  const state = 'expected';
  let reply = state;
  const popup = {
    close: t.mock.fn(),
    location: {
      replace: () =>
        queueMicrotask(() => {
          function send(sender: string, source: object, code: string) {
            const data = { type: 'gt.page:github', state: reply, code };
            browser.dispatchEvent(
              Object.assign(new Event('message'), {
                source,
                origin: sender,
                data,
              })
            );
          }
          send('https://other.example', popup, 'wrong-origin');
          send(origin, {}, 'wrong-window');
          if (reply) send(origin, popup, 'expected-code');
          else controller.abort();
        }),
    },
  };
  const browser = Object.assign(new EventTarget(), {
    open: () => popup,
    location: { origin },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: browser,
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
  });
  const starts: object[] = [];
  const requests: object[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === '/auth/github/config')
      return Response.json({ configured: true });
    assert.ok(typeof init.body === 'string');
    if (url === '/auth/github/start') {
      starts.push(JSON.parse(init.body));
      return Response.json({
        url: 'https://github.com/login/oauth/authorize?state=' + state,
        ticket: 'held-in-tab',
      });
    }
    requests.push(JSON.parse(init.body));
    return Response.json({ token: 'gho_test' });
  });
  assert.ok(await githubConfigured(signal));
  assert.equal(await connectGitHub(signal), 'gho_test');
  assert.equal(await connectGitHub(signal, 'private'), 'gho_test');
  assert.deepEqual(starts, [{ access: 'public' }, { access: 'private' }]);
  reply = 'wrong-state';
  await assert.rejects(connectGitHub(signal));
  reply = '';
  await assert.rejects(connectGitHub(signal), { name: 'AbortError' });
  assert.equal(popup.close.mock.callCount(), 4);
  assert.deepEqual(requests, [
    { code: 'expected-code', state, ticket: 'held-in-tab' },
    { code: 'expected-code', state, ticket: 'held-in-tab' },
  ]);
});

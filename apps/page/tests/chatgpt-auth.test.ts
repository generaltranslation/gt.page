import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import {
  ChatGPTLoginError,
  ChatGPTRefreshError,
  prepareLogin,
  finishLogin,
  refreshLogin,
  revokeLogin,
} from '../src/remix/chatgpt-auth.server.ts';

const issuer = 'https://auth.openai.com';
const clientId = 'oaiapp_example';
const registration = {
  hostId: 'urn:uuid:' + crypto.randomUUID(),
  redirectUri: 'http://127.0.0.1:9463/auth/callback',
};
const response = {
  token_type: 'Bearer',
  access_token: 'access',
  refresh_token: 'refresh',
  expires_in: 3600,
  scope:
    'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
};

const { publicKey, privateKey } = await generateKeyPair('RS256');
const keys = [await exportJWK(publicKey)];

function sign(nonce: string, overrides: JWTPayload = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: issuer,
    aud: clientId,
    sub: 'abc',
    email: 'a@example.com',
    nonce,
    iat: now,
    exp: now + 3600,
    ...overrides,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .sign(privateKey);
}

function server(t: TestContext) {
  const requests: Request[] = [];
  const replies: Response[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (input: string, options: RequestInit) => {
      const request = new Request(input, options);
      if (request.url === issuer + '/.well-known/jwks.json')
        return Response.json({ keys });
      requests.push(request);
      return replies.shift() ?? new Response(null, { status: 400 });
    }
  );
  return { requests, replies };
}

function callback(state: string) {
  return new URLSearchParams({
    code: 'code',
    state,
    client_id: clientId,
    scope: response.scope,
  });
}

test('registers through loopback and binds the code, nonce and challenge to one request', async (t) => {
  const { requests, replies } = server(t);
  const attempt = prepareLogin(registration);
  const url = new URL(attempt.url);
  const params = url.searchParams;
  assert.equal(url.origin + url.pathname, issuer + '/api/accounts/authorize');
  assert.equal(params.get('client_id'), 'dynamic_agent_client');
  assert.equal(params.get('agent_name_hint'), 'gt.page');
  assert.equal(params.get('ext_agent_host_id'), registration.hostId);
  assert.equal(params.get('redirect_uri'), registration.redirectUri);
  assert.equal(params.get('scope'), response.scope);
  assert.equal(params.get('state'), attempt.state);
  assert.equal(params.get('nonce'), attempt.nonce);
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.ok(!attempt.url.includes(attempt.verifier));
  assert.throws(() =>
    prepareLogin({
      ...registration,
      redirectUri: 'https://example.com/callback',
    })
  );
  const fresh = prepareLogin(registration);
  for (const key of ['state', 'nonce', 'verifier'] as const)
    assert.notEqual(fresh[key], attempt[key]);

  replies.push(
    Response.json({ ...response, id_token: await sign(attempt.nonce) })
  );
  const start = Date.now();
  const creds = await finishLogin(attempt, callback(attempt.state));
  const req = requests[0]!;
  assert.equal(req.url, issuer + '/api/accounts/oauth/token');
  assert.equal(req.redirect, 'error');
  assert.equal(req.method, 'POST');
  assert.equal(req.headers.get('authorization'), null);
  const body = new URLSearchParams(await req.text());
  assert.equal(body.get('client_id'), clientId);
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('resource'), 'https://api.openai.com/v1');
  assert.equal(body.get('redirect_uri'), registration.redirectUri);
  assert.equal(body.get('code'), 'code');
  assert.equal(
    createHash('sha256').update(body.get('code_verifier')!).digest('base64url'),
    params.get('code_challenge')
  );
  assert.equal(creds.subject, 'abc');
  assert.equal(creds.email, 'a@example.com');
  assert.equal(creds.clientId, clientId);
  assert.ok(creds.expiresAt >= start + 3600_000);
  assert.deepEqual(creds.scopes, response.scope.split(' '));
});

test('rejects ambiguous or denied callbacks before any network request', async (t) => {
  const { requests } = server(t);
  const pending = prepareLogin(registration);
  const save = t.mock.fn(async (_id: string) => {});
  for (const [name, value] of [
    ['state', 'wrong'],
    ['iss', 'https://other.invalid'],
    ['error', 'access_denied'],
    ['code', ''],
    ['client_id', 'dynamic_agent_client'],
    ['client_id', 'invalid'],
    ['client_id', 'oaiapp_bad id'],
    ['client_id', ''],
  ] as const) {
    const params = callback(pending.state);
    params.set(name, value);
    await assert.rejects(finishLogin(pending, params, save), ChatGPTLoginError);
  }
  const params = callback(pending.state);
  await assert.rejects(finishLogin({ ...pending, expiresAt: 0 }, params));
  await assert.rejects(
    finishLogin({ ...pending, clientId: 'another' }, params)
  );
  params.delete('client_id');
  await assert.rejects(finishLogin(pending, params));
  params.append('code', 'duplicate');
  await assert.rejects(finishLogin({ ...pending, clientId }, params));
  assert.equal(save.mock.callCount(), 0);
  assert.equal(requests.length, 0);
});

test('preserves a new registration before exchange and only requests consent on demand', async (t) => {
  const { requests, replies } = server(t);
  const pending = prepareLogin(registration);
  const saved: string[] = [];
  const save = async (id: string) => {
    await Promise.resolve();
    assert.equal(requests.length, 0);
    saved.push(id);
  };
  replies.push(Response.json({ error: 'invalid_grant' }, { status: 400 }));
  await assert.rejects(
    finishLogin(pending, callback(pending.state), save),
    (error) =>
      error instanceof ChatGPTLoginError &&
      !(error instanceof ChatGPTRefreshError)
  );
  assert.deepEqual(saved, [clientId]);
  assert.equal(requests.length, 1);
  const again = prepareLogin({ ...registration, clientId, reconsent: true });
  assert.equal(new URL(again.url).searchParams.get('prompt'), 'consent');
  const params = callback(again.state);
  params.delete('client_id');
  replies.push(
    Response.json({ ...response, id_token: await sign(again.nonce) })
  );
  assert.equal((await finishLogin(again, params, save)).clientId, clientId);
  assert.deepEqual(saved, [clientId]);
});

test('uses signed claims and token-endpoint permissions, ignoring callback scope', async (t) => {
  const { replies } = server(t);
  const pending = prepareLogin({
    ...registration,
    clientId,
    subject: 'abc',
    idToken: 'previous',
  });
  const params = callback(pending.state);
  params.delete('client_id');
  const url = new URL(pending.url);
  assert.equal(url.searchParams.get('client_id'), clientId);
  assert.equal(url.searchParams.get('id_token_hint'), 'previous');
  assert.ok(!url.searchParams.has('prompt'));
  assert.ok(!url.searchParams.has('agent_name_hint'));

  for (const claim of [
    { nonce: 'mismatch' },
    { iss: 'https://elsewhere.invalid' },
    { sub: 'someone-else' },
    { aud: 'other' },
    { azp: 'other' },
    { exp: 1 },
    { exp: undefined },
  ]) {
    replies.push(
      Response.json({ ...response, id_token: await sign(pending.nonce, claim) })
    );
    await assert.rejects(finishLogin(pending, params), ChatGPTLoginError);
  }
  const id = await sign(pending.nonce);
  for (const patch of [
    { id_token: id + '.bad' },
    { id_token: undefined },
    { scope: 'openid' },
    { scope: undefined },
    { expires_in: 0 },
  ]) {
    replies.push(Response.json({ ...response, id_token: id, ...patch }));
    await assert.rejects(finishLogin(pending, params), ChatGPTLoginError);
  }
  replies.push(Response.json({ ...response, id_token: id }));
  assert.equal((await finishLogin(pending, params)).subject, 'abc');
});

test('rotates refresh tokens and revokes the newest renewable session', async (t) => {
  const { requests, replies } = server(t);
  const pending = prepareLogin(registration);
  replies.push(
    Response.json({ ...response, id_token: await sign(pending.nonce) }),
    Response.json({
      ...response,
      access_token: 'next',
      refresh_token: 'new',
      scope: undefined,
    }),
    new Response(null)
  );
  const creds = await finishLogin(pending, callback(pending.state));
  const refreshed = await refreshLogin(creds);
  assert.equal(refreshed.refreshToken, 'new');
  assert.equal(refreshed.accessToken, 'next');
  assert.equal(refreshed.subject, creds.subject);
  assert.deepEqual(refreshed.scopes, creds.scopes);
  assert.deepEqual(
    Object.fromEntries(new URLSearchParams(await requests[1]!.text())),
    {
      client_id: clientId,
      resource: 'https://api.openai.com/v1',
      grant_type: 'refresh_token',
      refresh_token: 'refresh',
    }
  );
  assert.equal(await revokeLogin(refreshed), true);
  assert.equal(requests[2]!.url, issuer + '/api/accounts/oauth/revoke');
  assert.deepEqual(
    Object.fromEntries(new URLSearchParams(await requests[2]!.text())),
    {
      client_id: clientId,
      token: 'new',
      token_type_hint: 'refresh_token',
    }
  );
});

test('does not renew a revoked grant or switch to another account during refresh', async (t) => {
  const { requests, replies } = server(t);
  const pending = prepareLogin(registration);
  replies.push(
    Response.json({ ...response, id_token: await sign(pending.nonce) }),
    Response.json({ ...response, scope: 'openid resource.invoke' }),
    Response.json({
      ...response,
      id_token: await sign(pending.nonce, { sub: 'other' }),
    }),
    new Response('sensitive token endpoint details', { status: 401 }),
    new Response('sensitive malformed token response')
  );
  const creds = await finishLogin(pending, callback(pending.state));
  await assert.rejects(
    refreshLogin({ ...creds, refreshToken: undefined }),
    ChatGPTRefreshError
  );
  assert.equal(requests.length, 1);
  await assert.rejects(
    refreshLogin(creds),
    (error) =>
      error instanceof ChatGPTRefreshError && /plan access/.test(error.message)
  );
  await assert.rejects(refreshLogin(creds), /identity/);
  await assert.rejects(
    refreshLogin(creds),
    /didn’t accept the request for a sign-in token.*Start a new sign-in/
  );
  await assert.rejects(
    refreshLogin(creds),
    /couldn’t read the sign-in token.*Sign in to ChatGPT again/
  );
});

test('only terminal renewal errors invalidate the saved session', async (t) => {
  const { replies } = server(t);
  const pending = prepareLogin(registration);
  replies.push(
    Response.json({ ...response, id_token: await sign(pending.nonce) })
  );
  const creds = await finishLogin(pending, callback(pending.state));
  for (const error of [
    'invalid_grant',
    'invalid_refresh_token',
    'token_expired',
    'refresh_token_expired',
    'refresh_token_invalidated',
    { code: 'refresh_token_reused' },
  ]) {
    replies.push(Response.json({ error }, { status: 400 }));
    await assert.rejects(refreshLogin(creds), ChatGPTRefreshError);
  }
  for (const [status, error] of [
    [503, 'invalid_grant'],
    [429, 'rate_limited'],
    [400, 'invalid_client'],
  ] as const) {
    replies.push(Response.json({ error }, { status }));
    await assert.rejects(
      refreshLogin(creds),
      (failure) =>
        failure instanceof ChatGPTLoginError &&
        !(failure instanceof ChatGPTRefreshError)
    );
  }
});

test('retries transient revocation failures and reports unconfirmed revocation', async (t) => {
  const { requests, replies } = server(t);
  const pending = prepareLogin(registration);
  replies.push(
    Response.json({ ...response, id_token: await sign(pending.nonce) }),
    new Response(null, { status: 503 }),
    new Response(null, { status: 400 })
  );
  const creds = await finishLogin(pending, callback(pending.state));
  assert.equal(await revokeLogin(creds), false);
  assert.equal(requests.length, 3);
});

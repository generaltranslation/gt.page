import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import metadata from '../../page/public/oauth/client.json' with { type: 'json' };
import {
  begin,
  callbackUri,
  exchange,
  issuer,
  metadataUri,
  PangramRefreshError,
  refresh,
  register,
  resource,
  revoke,
  validCredentials,
} from '../src/pangramAuth.ts';

const clientId = 'client_test';
const oauth = issuer + '/oauth2/';
const service = { resource, authorization_servers: [issuer] };
const provider = {
  issuer,
  authorization_endpoint: oauth + 'authorize',
  registration_endpoint: oauth + 'register',
  token_endpoint: oauth + 'token',
  revocation_endpoint: oauth + 'revoke',
  code_challenge_methods_supported: ['S256'],
};
const cimd = { ...provider, client_id_metadata_document_supported: true };
const grant = {
  token_type: 'Bearer',
  access_token: 'test-token',
  expires_in: 300,
};
const saved = {
  clientId,
  accessToken: grant.access_token,
  refreshToken: 'saved-refresh',
  expires: 1,
};

function mock(t: TestContext, ...replies: (Response | Error)[]) {
  const calls: Request[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const request = new Request(url, init);
    calls.push(request);
    assert.equal(request.redirect, 'error');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.cache, 'no-store');
    request.signal.throwIfAborted();
    const next = replies.shift();
    assert.ok(next, 'Unexpected request');
    if (next instanceof Error) throw next;
    return next;
  });
  return calls;
}

test('Pangram selects the GT Page document without dynamic registration when the issuer supports it', async (t) => {
  assert.equal(metadataUri, 'https://gt.page/oauth/client.json');
  assert.equal(metadata.client_uri, 'https://gt.page/connections');
  assert.equal(metadata.logo_uri, 'https://gt.page/oauth/logo.png');
  assert.equal(metadata.policy_uri, 'https://gt.page/legal/privacy');
  assert.equal(metadata.tos_uri, 'https://gt.page/legal/terms');
  assert.deepEqual(metadata.redirect_uris, [callbackUri]);
  const calls = mock(
    t,
    Response.json(service),
    Response.json({ ...cimd, registration_endpoint: undefined }),
    Response.json(metadata, {
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  );
  assert.equal(await register(), metadataUri);
  assert.equal(calls.length, 3);
  const preflight = calls[2]!;
  assert.equal(preflight.url, metadataUri);
  assert.equal(preflight.method, 'GET');
  assert.equal(preflight.headers.has('authorization'), false);
  assert.throws(() => begin(metadataUri + '?test'));
});

test('Pangram falls back to the saved dynamic client when the hosted identity is unavailable or changed', async (t) => {
  const unavailable = [
    new TypeError('offline'),
    Response.redirect('https://other.test/'),
    new Response(JSON.stringify(metadata), {
      headers: { 'content-type': 'text/html' },
    }),
    Response.json(metadata, { status: 404 }),
    Response.json({ ...metadata, client_id: 'https://other.test/client.json' }),
    Response.json({ ...metadata, logo_uri: 'https://other.test/logo.png' }),
    Response.json({
      ...metadata,
      redirect_uris: [callbackUri, 'https://other.test/'],
    }),
    Response.json({
      ...metadata,
      token_endpoint_auth_method: 'client_secret_post',
    }),
  ];
  const calls = mock(
    t,
    ...unavailable.flatMap((reply) => [
      Response.json(service),
      Response.json(cimd),
      reply,
    ])
  );
  for (const _ of unavailable)
    assert.equal(await register(undefined, clientId), clientId);
  assert.equal(calls.length, unavailable.length * 3);
});

test('Pangram never uses a URL from the registration cache or dynamic registration endpoint', async (t) => {
  const calls = mock(
    t,
    Response.json(service),
    Response.json(cimd),
    new TypeError('offline'),
    Response.json({ client_id: metadataUri })
  );
  await assert.rejects(register(undefined, metadataUri), /registration failed/);
  const request = calls[3]!;
  assert.equal(request.url, oauth + 'register');
  assert.doesNotMatch(await request.text(), /gt\.page|logo_uri/);
});

test('Pangram pins discovery and registers only a public, loopback client', async (t) => {
  const calls = mock(
    t,
    Response.json(service),
    Response.json(provider),
    Response.json(
      {
        client_id: clientId,
        token_endpoint_auth_method: 'none',
        redirect_uris: [callbackUri],
      },
      { status: 201 }
    )
  );
  assert.equal(await register(), clientId);
  assert.equal(resource, 'https://mcp.pangram.com/mcp');
  assert.equal(issuer, 'https://straightforward-velocity-64.authkit.app');
  assert.equal(callbackUri, 'http://127.0.0.1:9465/pangram/callback');
  assert.deepEqual(
    calls.map(({ method, url }) => [method, url]),
    [
      ['GET', 'https://mcp.pangram.com/.well-known/oauth-protected-resource'],
      ['GET', issuer + '/.well-known/oauth-authorization-server'],
      ['POST', oauth + 'register'],
    ]
  );
  assert.deepEqual(await calls[2]!.json(), {
    client_name: 'GT Page',
    application_type: 'native',
    redirect_uris: [callbackUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'openid profile email offline_access',
  });
});

test('Pangram rejects issuer, endpoint, PKCE or registration substitutions', async (t) => {
  const other = 'https://other.test/';
  const calls = mock(
    t,
    Response.json({ ...service, authorization_servers: [other + issuer] }),
    Response.json(provider),
    Response.json(service),
    Response.json({ ...provider, token_endpoint: other }),
    Response.json(service),
    Response.json({ ...provider, code_challenge_methods_supported: ['plain'] }),
    Response.json(service),
    Response.json(provider),
    Response.json({ client_id: clientId, client_secret: 'private' }),
    Response.json(service),
    Response.json(provider),
    Response.json({ client_id: clientId, redirect_uris: [other] })
  );
  for (let i = 0; i < 3; i++)
    await assert.rejects(register(), /Unexpected Pangram provider/);
  assert.equal(calls.length, 6);
  for (let i = 0; i < 2; i++)
    await assert.rejects(register(), /registration failed/);
  assert.equal(calls.length, 12);
  assert.throws(() => begin(other));
});

test('Pangram binds browser and code exchange to the same PKCE challenge, resource and client', async (t) => {
  const calls = mock(
    t,
    Response.json({
      ...grant,
      refresh_token: 'saved-refresh',
      id_token: 'unused',
    })
  );
  t.mock.method(Date, 'now', () => 1000);
  const first = begin(clientId);
  const second = begin(clientId);
  assert.notEqual(first.state, second.state);
  assert.notEqual(first.verifier, second.verifier);
  const url = new URL(first.url);
  assert.equal(url.origin + url.pathname, oauth + 'authorize');
  assert.equal(url.href.includes(first.verifier), false);
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: clientId,
    redirect_uri: callbackUri,
    response_type: 'code',
    resource,
    scope: 'openid profile email offline_access',
    state: first.state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256')
      .update(first.verifier)
      .digest('base64url'),
  });
  await assert.rejects(exchange(clientId, first.verifier, ''));
  await assert.rejects(exchange(clientId, 'short', 'fake-code'));
  assert.equal(calls.length, 0);
  assert.deepEqual(await exchange(clientId, first.verifier, 'fake-code'), {
    ...saved,
    expires: 301000,
  });
  const request = calls[0]!;
  assert.equal(request.url, oauth + 'token');
  assert.deepEqual(Object.fromEntries(await request.formData()), {
    client_id: clientId,
    redirect_uri: callbackUri,
    grant_type: 'authorization_code',
    resource,
    code: 'fake-code',
    code_verifier: first.verifier,
  });
});

test('Pangram saves rotated refresh tokens, retains omitted ones and revokes only the latest', async (t) => {
  const calls = mock(
    t,
    Response.json({ ...grant, refresh_token: 'rotated' }),
    Response.json(grant),
    new Response(null)
  );
  const rotated = await refresh(saved);
  assert.equal(rotated.refreshToken, 'rotated');
  const next = await refresh(rotated);
  assert.equal(next.refreshToken, 'rotated');
  await revoke(next);
  await revoke({ ...next, refreshToken: undefined });
  assert.equal(calls.length, 3);
  for (const [i, value] of ['saved-refresh', 'rotated'].entries()) {
    assert.equal(calls[i]!.url, oauth + 'token');
    assert.deepEqual(Object.fromEntries(await calls[i]!.formData()), {
      client_id: clientId,
      grant_type: 'refresh_token',
      resource,
      refresh_token: value,
    });
  }
  assert.equal(calls[2]!.url, oauth + 'revoke');
  assert.deepEqual(Object.fromEntries(await calls[2]!.formData()), {
    client_id: clientId,
    token_type_hint: 'refresh_token',
    token: 'rotated',
  });
});

test('Pangram distinguishes rejected refreshes from outages, malformed replies and cancellation', async (t) => {
  const invalid = [
    { ...grant, access_token: 'token\nvalue' },
    { ...grant, token_type: 'Basic' },
    { ...grant, expires_in: 0 },
    { ...grant, refresh_token: null },
    { ...grant, expires_in: Number.MAX_SAFE_INTEGER },
  ];
  const calls = mock(
    t,
    Response.json({ error: 'invalid_grant' }, { status: 400 }),
    Response.json({ error: 'invalid_grant' }, { status: 503 }),
    new Response('bad response including private data'),
    ...invalid.map((reply) => Response.json(reply)),
    new Response(null, { status: 503 })
  );
  assert.equal(validCredentials(saved), true);
  assert.equal(
    validCredentials({ ...saved, accessToken: 'broken token' }),
    false
  );
  await assert.rejects(
    refresh({ ...saved, refreshToken: undefined }),
    PangramRefreshError
  );
  assert.equal(calls.length, 0);
  await assert.rejects(refresh(saved), PangramRefreshError);
  await assert.rejects(refresh(saved), /exchange failed/);
  await assert.rejects(refresh(saved), { message: 'Invalid Pangram response' });
  for (const _ of invalid)
    await assert.rejects(
      refresh(saved),
      /Invalid Pangram grant|exchange failed/
    );
  await assert.rejects(revoke(saved), /revocation failed/);
  await assert.rejects(refresh(saved, AbortSignal.abort()), {
    name: 'AbortError',
  });
});

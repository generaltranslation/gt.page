import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import metadata from '../../page/public/oauth/client.json' with { type: 'json' };
import { appOrigin } from '../../page/src/library/platform.ts';
import {
  maxPangramLength,
  pangramChecksPerMinute,
  PangramError,
} from '../../page/src/library/pangramProtocol.ts';
import { createPangram } from '../src/pangram.ts';
import {
  callbackUri,
  issuer,
  metadataUri,
  resource,
} from '../src/pangramAuth.ts';

const clientId = 'client_test';
const scan = { text: 'Private sample.', requestId: randomUUID() };
const automatic = { ...scan, automatic: true };
const disconnected = { connected: false, pending: false, enabled: false };
const connected = { ...disconnected, connected: true };
const token = {
  access_token: 'private-access',
  refresh_token: 'private-refresh',
  token_type: 'Bearer',
  expires_in: 300,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture(t: TestContext) {
  const directory = mkdtempSync(join(tmpdir(), 'gt-page-pangram-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'pangram.enc');
  const client = join(directory, 'pangram-client');
  writeFileSync(client, clientId);
  const vault = new Map<string, string>();
  const safeStorage = {
    isAsyncEncryptionAvailable: t.mock.fn(async () => true),
    encryptStringAsync: t.mock.fn(async (value: string) => {
      const id = randomUUID();
      vault.set(id, value);
      return Buffer.from(id);
    }),
    decryptStringAsync: t.mock.fn(async (buffer: Buffer) => ({
      result: vault.get(buffer.toString())!,
      shouldReEncrypt: false,
    })),
  };
  const network = t.mock.fn(async (url: string, _init: RequestInit) => {
    if (url === issuer + '/oauth2/revoke') return new Response(null);
    assert.equal(url, issuer + '/oauth2/token');
    return Response.json(token);
  });
  const site = t.mock.fn(async () => Response.json(metadata));
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (
      url ===
      new URL(resource).origin + '/.well-known/oauth-protected-resource'
    )
      return Response.json({ resource, authorization_servers: [issuer] });
    if (url === issuer + '/.well-known/oauth-authorization-server')
      return Response.json({
        issuer,
        authorization_endpoint: issuer + '/oauth2/authorize',
        token_endpoint: issuer + '/oauth2/token',
        revocation_endpoint: issuer + '/oauth2/revoke',
        registration_endpoint: issuer + '/oauth2/register',
        code_challenge_methods_supported: ['S256'],
        client_id_metadata_document_supported: true,
      });
    if (url === metadataUri) return site();
    return network(url, init);
  });
  const open = t.mock.fn(async (_url: string) => {});
  const listen = t.mock.fn(async () => {});
  const check = t.mock.fn<NonNullable<Parameters<typeof createPangram>[3]>>(
    async () => [{ start: 0, end: 7 }]
  );
  let host = createPangram({ directory, safeStorage }, open, listen, check);
  function restart(keychainIdentity?: string) {
    host.close();
    host = createPangram(
      { directory, safeStorage, keychainIdentity },
      open,
      listen,
      check
    );
  }
  t.after(() => host.close());
  async function send(
    action: string,
    extra = {},
    status = 200,
    origin = appOrigin
  ) {
    const response = await host.handle(
      new Request(appOrigin + '/pangram', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      })
    );
    const data = await response.json();
    assert.doesNotMatch(
      JSON.stringify(data),
      /Private sample|private-|client_test|authkit\.app/
    );
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }
  async function start(expected = metadataUri) {
    assert.deepEqual(await send('login'), { ...disconnected, pending: true });
    const url = new URL(open.mock.calls.at(-1)!.arguments[0]);
    assert.equal(url.searchParams.get('client_id'), expected);
    return new URLSearchParams({
      state: url.searchParams.get('state')!,
      code: 'private-code',
      iss: issuer,
    });
  }
  function callback(
    params: URLSearchParams,
    headers: Record<string, string> = {}
  ) {
    return host.callback(
      new Request(callbackUri + '?' + params, {
        headers: { host: new URL(callbackUri).host, ...headers },
      })
    );
  }
  async function connect(expected = metadataUri) {
    const params = await start(expected);
    const response = await callback(params);
    const text = await response.text();
    assert.match(text, /<h1>Pangram connected<\/h1>/);
    assert.match(text, /You can close this tab safely\./);
    assert.match(text, /action="\/return".*>Return to GT Page<svg/);
    assert.match(text, /history\.replaceState.*window\.close/);
    assert.ok(!text.includes(params.get('state')!));
    assert.doesNotMatch(text, /private-|authkit\.app/);
    assert.deepEqual(await send('status'), connected);
    return params;
  }
  return {
    send,
    start,
    callback,
    connect,
    get host() {
      return host;
    },
    restart,
    path,
    client,
    safeStorage,
    check,
    network,
    site,
    listen,
    open,
  };
}

test('Pangram migrates cached registrations on reconnect and keeps each grant bound to its client', async (t) => {
  const { send, connect, restart, network, site, client } = fixture(t);
  site.mock.mockImplementationOnce(
    async () => new Response(null, { status: 404 })
  );
  for (const id of [clientId, metadataUri]) {
    network.mock.mockImplementationOnce(async () =>
      Response.json({ ...token, expires_in: 1 })
    );
    await connect(id);
    restart();
    await send('scan', scan);
    await send('logout');
    const requests = network.mock.calls.slice(-3);
    assert.equal(requests.length, 3);
    for (const {
      arguments: [, init],
    } of requests) {
      assert.equal((init.body as URLSearchParams).get('client_id'), id);
    }
    assert.equal(readFileSync(client, 'utf8'), clientId);
  }
  assert.equal(site.mock.callCount(), 2);
});

test('Pangram uses the private desktop protocol and never unlocks for status or opens a scan during login', async (t) => {
  const {
    send,
    connect,
    host,
    path,
    client,
    safeStorage,
    check,
    network,
    callback,
  } = fixture(t);
  await send('login', {}, 403, 'https://gt.page');
  await send('scan', scan, 502);
  await send('scan', { ...scan, requestId: 'bad' }, 400);
  await send('scan', { ...scan, text: 'a'.repeat(maxPangramLength + 1) }, 400);
  await send('scan', { ...scan, text: '\u0000' }, 400);
  assert.deepEqual(await send('status'), disconnected);
  assert.equal(network.mock.callCount(), 0);
  const params = await connect();
  assert.equal((await callback(params)).status, 403);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(check.mock.callCount(), 0);
  assert.doesNotMatch(readFileSync(path, 'utf8'), /private-|client_test/);
  host.close();
  assert.deepEqual(await send('status'), connected);
  assert.equal(safeStorage.decryptStringAsync.mock.callCount(), 0);
  assert.deepEqual(await send('scan', scan), {
    ranges: [{ start: 0, end: 7 }],
  });
  assert.deepEqual(check.mock.calls[0]!.arguments.slice(0, 2), [
    token.access_token,
    scan.text,
  ]);
  assert.deepEqual(await send('logout'), disconnected);
  assert.equal(existsSync(path), false);
  assert.equal(readFileSync(client, 'utf8'), clientId);
  assert.equal(
    network.mock.calls.at(-1)!.arguments[0],
    issuer + '/oauth2/revoke'
  );
});

test('Pangram only accepts a live single-use callback with the right issuer and state', async (t) => {
  const { send, start, callback, network } = fixture(t);
  const params = await start();
  for (const name of ['state', 'iss']) {
    const copy = new URLSearchParams(params);
    copy.delete(name);
    assert.equal((await callback(copy)).status, 403);
    copy.set(name, 'wrong');
    assert.equal((await callback(copy)).status, 403);
    copy.append(name, params.get(name)!);
    assert.equal((await callback(copy)).status, 403);
  }
  assert.equal((await callback(params, { host: 'example.org' })).status, 403);
  assert.equal(
    (await callback(params, { 'x-forwarded-host': 'example.org' })).status,
    403
  );
  await send('login', {}, 409);
  await send('cancel');
  assert.equal((await callback(params)).status, 403);
  const denied = await start();
  denied.set('error', 'access_denied');
  const page = await (await callback(denied)).text();
  assert.match(page, /<h1>Pangram didn’t connect<\/h1>/);
  assert.match(page, /try again in GT Page/);
  assert.equal((await send('status')).notice, 'login');
  const expired = await start();
  const later = Date.now() + 601_000;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await send('status')).notice, 'expired');
  assert.equal((await callback(expired)).status, 403);
  assert.equal(network.mock.callCount(), 0);
});

test('Pangram revokes a late grant and never writes credentials if cancelled during encryption', async (t) => {
  const { send, start, callback, safeStorage, path, network } = fixture(t);
  const block = deferred<Buffer<ArrayBuffer>>();
  const ready = deferred<void>();
  safeStorage.encryptStringAsync.mock.mockImplementationOnce(async () => {
    ready.resolve();
    return block.promise;
  });
  const params = await start();
  const response = callback(params);
  await ready.promise;
  assert.equal((await callback(params)).status, 403);
  await send('cancel');
  block.resolve(Buffer.from('unused'));
  assert.match(await (await response).text(), /Pangram didn’t connect/);
  assert.equal(existsSync(path), false);
  assert.equal(
    network.mock.calls.at(-1)!.arguments[0],
    issuer + '/oauth2/revoke'
  );
});

test('Pangram refuses overlapping scans, isolates stop by request and ignores stale results', async (t) => {
  const { send, connect, host, check } = fixture(t);
  await connect();
  for (const stop of ['stop', 'close', 'logout']) {
    const block = deferred<[]>();
    const ready = deferred<AbortSignal>();
    check.mock.mockImplementationOnce(async (_token, _text, signal) => {
      ready.resolve(signal);
      return block.promise;
    });
    const response = send('scan', scan, 408);
    const signal = await ready.promise;
    await send('scan', scan, 409);
    await send('stop', { requestId: randomUUID() });
    assert.equal(signal.aborted, false);
    if (stop === 'close') host.close();
    else await send(stop, { requestId: scan.requestId });
    assert.equal(signal.aborted, true);
    block.resolve([]);
    assert.deepEqual(await response, { error: 'failed' });
  }
  assert.equal(check.mock.callCount(), 3);
});

test('automatic checks require encrypted consent for this account and keychain', async (t) => {
  const { send, connect, check, restart, path, safeStorage } = fixture(t);
  await send('enable', {}, 502);
  await connect();
  const original = readFileSync(path);
  await send('scan', automatic, 403);
  await send('scan', { ...scan, automatic: 'yes' }, 400);
  assert.deepEqual(await send('enable'), { ...connected, enabled: true });
  const reads = safeStorage.decryptStringAsync.mock.callCount();
  restart();
  assert.equal((await send('status')).enabled, true);
  assert.equal(safeStorage.decryptStringAsync.mock.callCount(), reads);
  restart('different-build');
  assert.deepEqual(await send('status'), connected);
  await send('scan', automatic, 403);
  // A stale startup hint cannot opt a previously manual grant into scanning.
  writeFileSync(path, original);
  restart();
  assert.deepEqual(await send('scan', automatic, 502), { error: 'access' });
  assert.deepEqual(await send('status'), connected);
  assert.equal(check.mock.callCount(), 0);
  await send('enable');
  restart();
  await send('scan', automatic);
  assert.deepEqual(await send('disable'), connected);
  restart();
  assert.deepEqual(await send('status'), connected);
  await send('scan', automatic, 403);
  await send('scan', scan);
  assert.equal(check.mock.callCount(), 2);
});

test('a keychain denial pauses automatic checks until the user opts back in', async (t) => {
  const { send, connect, check, safeStorage, restart } = fixture(t);
  await connect();
  await send('enable');
  safeStorage.decryptStringAsync.mock.mockImplementationOnce(async () => {
    throw new Error('private-keychain');
  });
  assert.deepEqual(await send('scan', automatic, 502), { error: 'storage' });
  assert.deepEqual(await send('status'), { ...connected, notice: 'storage' });
  const reads = safeStorage.decryptStringAsync.mock.callCount();
  restart();
  assert.deepEqual(await send('status'), connected);
  await send('scan', automatic, 403);
  assert.equal(safeStorage.decryptStringAsync.mock.callCount(), reads);
  assert.deepEqual(await send('enable'), { ...connected, enabled: true });
  await send('scan', automatic);
  assert.equal(check.mock.callCount(), 1);
});

test('automatic checks reuse positive and empty results across reloads, until refreshed or disconnected', async (t) => {
  const { send, connect, check, host } = fixture(t);
  await connect();
  await send('enable');
  const result = await send('scan', automatic);
  host.close();
  assert.deepEqual(await send('scan', automatic), result);
  assert.equal(check.mock.callCount(), 1);
  check.mock.mockImplementationOnce(async () => []);
  await send('scan', scan);
  assert.deepEqual(await send('scan', automatic), { ranges: [] });
  assert.equal(check.mock.callCount(), 2);
  const edited = { ...automatic, text: scan.text + ' Changed.' };
  check.mock.mockImplementationOnce(async () => {
    throw new PangramError('credits');
  });
  await send('scan', edited, 502);
  await send('scan', edited);
  assert.equal(check.mock.callCount(), 4);
  await send('logout');
  await connect();
  await send('scan', automatic, 403);
  await send('enable');
  await send('scan', automatic);
  assert.equal(check.mock.callCount(), 5);
});

test('the in-memory Pangram cache drops cold, oversized and day-old results', async (t) => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const { send, connect, check } = fixture(t);
  await connect();
  await send('enable');
  for (let i = 0; i < 65; i++) {
    now += 3_000;
    await send('scan', { ...automatic, text: 'Document ' + i });
  }
  await send('scan', { ...automatic, text: 'Document 1' });
  assert.equal(check.mock.callCount(), 65);
  await send('scan', { ...automatic, text: 'Document 0' });
  assert.equal(check.mock.callCount(), 66);
  now += 24 * 60 * 60 * 1000;
  await send('scan', { ...automatic, text: 'Document 1' });
  assert.equal(check.mock.callCount(), 67);
  check.mock.mockImplementationOnce(async () =>
    Array.from({ length: 1025 }, (_, i) => ({ start: i, end: i + 1 }))
  );
  const large = { ...automatic, text: 'A'.repeat(1025) };
  await send('scan', large);
  await send('scan', large);
  assert.equal(check.mock.callCount(), 69);
});

test('manual and automatic Pangram checks share a rolling minute across documents and reloads', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  const { send, connect, check, host } = fixture(t);
  await connect();
  await send('enable');
  const cached = await send('scan', scan);
  t.mock.timers.tick(10_000);
  for (let i = 1; i < pangramChecksPerMinute; i++)
    await send('scan', { ...automatic, text: 'Document ' + i });
  host.close();
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const edited = { ...automatic, text: 'A new draft.' };
  const cancelled = send('scan', edited, 408);
  await nextTurn();
  assert.deepEqual(await send('scan', automatic), cached);
  await send('disable');
  await cancelled;
  await send('enable');
  const waiting = send('scan', edited);
  await nextTurn();
  t.mock.timers.tick(49_999);
  await nextTurn();
  assert.equal(check.mock.callCount(), pangramChecksPerMinute);
  assert.equal(timeout.mock.callCount(), 0);
  t.mock.timers.tick(1);
  await waiting;
  assert.equal(check.mock.callCount(), pangramChecksPerMinute + 1);
  const manual = send('scan', scan);
  await nextTurn();
  t.mock.timers.tick(9_999);
  await nextTurn();
  assert.equal(check.mock.callCount(), pangramChecksPerMinute + 1);
  t.mock.timers.tick(1);
  await manual;
  assert.equal(check.mock.callCount(), pangramChecksPerMinute + 2);
});

test('disabling automatic checks aborts the active request and ignores a late result', async (t) => {
  const { send, connect, check } = fixture(t);
  await connect();
  await send('enable');
  const ready = deferred<AbortSignal>();
  const block = deferred<[]>();
  check.mock.mockImplementationOnce(async (_token, _text, signal) => {
    ready.resolve(signal);
    return block.promise;
  });
  const result = send('scan', automatic, 408);
  const signal = await ready.promise;
  await send('disable');
  assert.ok(signal.aborted);
  block.resolve([]);
  await result;
  await send('enable');
  await send('scan', automatic);
  assert.equal(check.mock.callCount(), 2);
});

test('Pangram persists rotated grants before scanning and never retries billable requests', async (t) => {
  const { send, connect, network, check } = fixture(t);
  network.mock.mockImplementationOnce(async () =>
    Response.json({ ...token, expires_in: 1 })
  );
  await connect();
  network.mock.mockImplementationOnce(async () =>
    Response.json({ ...token, access_token: 'rotated' })
  );
  await send('enable');
  check.mock.mockImplementationOnce(async () => {
    throw new PangramError('credits');
  });
  assert.deepEqual(await send('scan', automatic, 502), { error: 'credits' });
  assert.equal(check.mock.callCount(), 1);
  assert.equal(check.mock.calls[0]!.arguments[0], 'rotated');
  await send('scan', automatic);
  assert.equal(check.mock.calls[1]!.arguments[0], 'rotated');
  assert.equal(network.mock.callCount(), 2);
  check.mock.mockImplementationOnce(async () => {
    throw new PangramError('expired');
  });
  await send('scan', scan, 502);
  assert.deepEqual(await send('status'), disconnected);
});

test('Disconnect during renewal revokes the new refresh token and sends no text', async (t) => {
  const { send, connect, network, check, path } = fixture(t);
  network.mock.mockImplementationOnce(async () =>
    Response.json({ ...token, expires_in: 1 })
  );
  await connect();
  const ready = deferred<void>();
  const renewal = deferred<Response>();
  network.mock.mockImplementationOnce(async () => {
    ready.resolve();
    return renewal.promise;
  });
  const response = send('scan', scan, 408);
  await ready.promise;
  const logout = send('logout');
  await new Promise<void>((resolve) => setImmediate(resolve));
  renewal.resolve(
    Response.json({ ...token, refresh_token: 'private-rotated' })
  );
  await response;
  assert.deepEqual(await logout, disconnected);
  const last = network.mock.calls.at(-1)!.arguments;
  assert.equal(last[0], issuer + '/oauth2/revoke');
  assert.equal(
    (last[1]!.body as URLSearchParams).get('token'),
    'private-rotated'
  );
  assert.equal(existsSync(path), false);
  assert.equal(check.mock.callCount(), 0);
});

test('Pangram keeps the account through outages and discards a rejected refresh token', async (t) => {
  const { send, connect, network, check } = fixture(t);
  network.mock.mockImplementationOnce(async () =>
    Response.json({ ...token, expires_in: 1 })
  );
  await connect();
  network.mock.mockImplementationOnce(
    async () => new Response('private-service-error', { status: 500 })
  );
  assert.deepEqual(await send('scan', scan, 502), { error: 'failed' });
  assert.equal((await send('status')).connected, true);
  network.mock.mockImplementationOnce(async () =>
    Response.json({ error: 'invalid_grant' }, { status: 400 })
  );
  assert.deepEqual(await send('scan', scan, 502), { error: 'expired' });
  assert.equal((await send('status')).connected, false);
  assert.equal(check.mock.callCount(), 0);
});

test('Pangram reports local listener and keychain failures without exposing their contents', async (t) => {
  const { send, start, callback, safeStorage, listen, open, path } = fixture(t);
  listen.mock.mockImplementationOnce(async () => {
    throw new Error('private-listener');
  });
  assert.deepEqual(await send('login', {}, 502), { error: 'listen' });
  assert.equal(open.mock.callCount(), 0);
  safeStorage.isAsyncEncryptionAvailable.mock.mockImplementationOnce(
    async () => false
  );
  await callback(await start());
  assert.equal((await send('status')).notice, 'storage');
  assert.equal(existsSync(path), false);
  writeFileSync(path, 'bad handle');
  assert.deepEqual(await send('scan', scan, 502), { error: 'storage' });
  assert.equal((await send('logout')).notice, 'logout');
  assert.equal(existsSync(path), false);
});

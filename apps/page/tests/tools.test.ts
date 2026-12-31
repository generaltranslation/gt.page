import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import {
  toolDefinitions,
  toolInstructions,
} from '../src/remix/toolDefinitions.ts';
import { createToolBridge } from '../src/remix/tools.server.ts';

const host = '127.0.0.1:9463';
const origin = 'http://' + host;
function post(
  path: string,
  data: object,
  headers: Record<string, string> = {},
  signal?: AbortSignal
) {
  return new Request(origin + path, {
    method: 'POST',
    signal,
    headers: { host, origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
}
type Link = { token: string; owner: string; expires: number };
const name = 'read_editor_source';
function setup() {
  const bridge = createToolBridge();
  const manage = (
    action: string,
    data: object = {},
    headers = {},
    signal?: AbortSignal
  ) => bridge.manage(post('/auth/tools', { ...data, action }, headers, signal));
  const client = (
    token: string,
    data: object,
    headers = {},
    signal?: AbortSignal
  ) => {
    const request = post(
      '/mcp',
      { jsonrpc: '2.0', ...data },
      {
        authorization: 'Bearer ' + token,
        accept: 'application/json, text/event-stream',
      },
      signal
    );
    // Native MCP clients can omit the browser origin.
    request.headers.delete('origin');
    for (const [key, value] of Object.entries(headers))
      request.headers.set(key, String(value));
    return bridge.mcp(request);
  };
  const tools = { method: 'tools/list', id: 'list' };
  const share = async (): Promise<Link> => (await manage('share')).json();
  const call = (
    token: string,
    id: number | string,
    args: object = {},
    signal?: AbortSignal
  ) =>
    client(
      token,
      { method: 'tools/call', id, params: { name, arguments: args } },
      {},
      signal
    ).then((r) => r.json());
  const poll = async (link: Link) => (await manage('poll', link)).json();
  const result = (link: Link, id: string, reply: unknown) =>
    manage('result', { ...link, id, result: reply });
  return { bridge, manage, client, share, call, poll, result, tools };
}

test('desktop pairing wakes the owner once and grants only MCP access', async () => {
  const { manage, poll, client, tools } = setup();
  const pairing = { desktop: 'chatgpt', channel: crypto.randomUUID() };
  const link = await (await manage('share', pairing)).json();
  assert.deepEqual(Object.keys(link).sort(), ['expires', 'owner', 'token']);
  const waiting = poll(link);
  await setImmediate();
  const replies = await Promise.all([
    manage('attach', pairing),
    manage('attach', pairing),
  ]);
  assert.deepEqual(
    replies.map((r) => r.status).sort((a, b) => a - b),
    [200, 410]
  );
  const ok = replies.find((r) => r.ok)!;
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  const grant = await ok.json();
  assert.deepEqual(grant, { token: link.token, expires: link.expires });
  assert.deepEqual(await waiting, { connected: true });
  assert.equal((await client(grant.token, tools)).status, 200);
  assert.equal((await manage('end', grant)).status, 410);
  assert.equal((await manage('end', link)).status, 200);
  assert.equal((await client(grant.token, tools)).status, 401);
  assert.equal((await manage('attach', pairing)).status, 410);
  assert.equal((await manage('share', pairing)).status, 409);
});

test('desktop pairing requires the exact app, a fresh UUIDv4 and a local same-origin POST', async () => {
  const { bridge, manage } = setup();
  const channel = crypto.randomUUID();
  const pairing = { desktop: 'chatgpt', channel };
  for (const invalid of [
    { channel },
    { desktop: 'chatgpt' },
    { desktop: 'other', channel },
    { ...pairing, channel: 42 },
    { ...pairing, channel: channel + 'x' },
    { ...pairing, channel: '00000000-0000-1000-8000-000000000000' },
    { ...pairing, channel: '00000000-0000-4000-0000-000000000000' },
    { ...pairing, owner: 'extra' },
  ]) {
    for (const action of ['share', 'attach'])
      assert.equal((await manage(action, invalid)).status, 400);
  }
  const link = await (await manage('share', pairing)).json();
  assert.equal((await manage('share', pairing)).status, 409);
  assert.equal(
    (await manage('attach', { desktop: 'other', channel })).status,
    400
  );
  assert.equal(
    (await manage('attach', { ...pairing, channel: crypto.randomUUID() }))
      .status,
    410
  );
  assert.equal(
    (await manage('attach', pairing, { origin: 'https://example.org' })).status,
    403
  );
  const get = await bridge.manage(
    new Request(
      origin +
        '/auth/tools?' +
        new URLSearchParams({ action: 'attach', ...pairing }),
      { headers: { host, origin } }
    )
  );
  assert.equal(get.status, 403);
  assert.equal((await manage('attach', pairing)).status, 200);
  await manage('end', link);
});

test('ending a lease, losing the owner or waiting five minutes invalidates an unclaimed pairing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const { manage } = setup();
  const start = async () => {
    const pairing = { desktop: 'chatgpt', channel: crypto.randomUUID() };
    return { pairing, link: await (await manage('share', pairing)).json() };
  };
  const revoked = await start();
  const idle = await start();
  const live = await start();
  await manage('end', revoked.link);
  assert.equal((await manage('attach', revoked.pairing)).status, 410);
  for (let i = 0; i < 15; i++) {
    const heartbeat = manage('poll', live.link);
    await setImmediate();
    t.mock.timers.tick(20_000);
    assert.equal((await heartbeat).status, i === 14 ? 410 : 200);
    if (i === 5)
      assert.equal((await manage('attach', idle.pairing)).status, 410);
  }
  assert.equal((await manage('attach', live.pairing)).status, 410);
  assert.equal((await manage('poll', live.link)).status, 410);
});

test('isolates local callers and requires separate access for MCP and tab requests', async () => {
  const { manage, client, share, tools } = setup();
  const a = await share();
  assert.match(a.token, /^[0-9a-f]{64}$/);
  assert.notEqual(a.owner, a.token);
  for (const headers of [
    { origin: 'null' },
    { origin: 'http://localhost:3333' },
    { host: 'example.com' },
    { 'x-forwarded-host': host },
    { 'x-forwarded-for': '127.0.0.1' },
    { forwarded: 'for=127.0.0.1' },
  ]) {
    assert.equal((await manage('share', {}, headers)).status, 403);
    assert.equal((await client(a.token, tools, headers)).status, 403);
  }
  assert.equal((await client(a.owner, tools)).status, 401);
  const missing = await client('', tools);
  assert.equal(missing.status, 401);
  assert.equal(
    (await missing.json()).error,
    'This session doesn’t have access to the editor tools. Connect from the gt.page Library.'
  );
  for (const action of ['poll', 'end', 'result'])
    assert.equal(
      (await manage(action, { token: a.token, owner: a.token })).status,
      410
    );
  assert.equal((await client(a.token, tools)).status, 200);
  await manage('end', a);
  assert.equal((await client(a.token, tools)).status, 401);
  assert.equal((await manage('poll', a)).status, 410);
});

test('wakes a waiting tab on initialize and forwards live tool calls only to the paired tab', async () => {
  const { manage, client, share, poll, result, call, tools } = setup();
  const a = await share();
  const b = await share();
  const waiting = poll(a);
  await setImmediate();
  const init = await client(a.token, {
    method: 'initialize',
    id: 0,
    params: {
      protocolVersion: '2025-11-25',
      clientInfo: { name: 'test-client', version: '1' },
      capabilities: {},
    },
  });
  assert.equal((await init.json()).result.instructions, toolInstructions);
  assert.deepEqual(await waiting, { connected: true });
  assert.equal(
    (await client(a.token, { method: 'notifications/initialized' })).status,
    202
  );
  const list = await client(a.token, tools, {
    'mcp-protocol-version': '2025-11-25',
  });
  assert.deepEqual((await list.json()).result.tools, toolDefinitions);

  const pending = poll(a);
  const args = { file: 'grading/analyze.ts' };
  const request = call(a.token, 'abc', args);
  const status = await pending;
  const id = status.call.id;
  assert.notEqual(id, 'abc');
  assert.deepEqual(status, { connected: true, call: { id, name, args } });
  assert.equal((await result(b, id, { value: 'wrong tab' })).status, 409);
  assert.equal((await result(a, id, [])).status, 400);
  assert.equal((await result(a, id, { value: 'from browser' })).status, 200);
  assert.equal((await result(a, id, {})).status, 409);
  const reply = await request;
  assert.equal(reply.id, 'abc');
  assert.deepEqual(JSON.parse(reply.result.content[0].text), {
    value: 'from browser',
  });
  const next = call(a.token, 'another');
  const status2 = await poll(a);
  assert.notEqual(status2.call.id, id);
  await result(a, status2.call.id, { error: 'User declined.' });
  const failure = await next;
  assert.equal(failure.result.isError, true);
  assert.equal(failure.result.content[0].text, 'User declined.');
  await manage('end', a);
  await manage('end', b);
});

test('delivers queued calls in order at most once and bounds concurrent requests', async () => {
  const { manage, share, poll, result, call } = setup();
  const a = await share();
  const requests = Array.from({ length: 8 }, (_, i) => call(a.token, i, { i }));
  const first = await poll(a);
  assert.equal(first.call.args.i, 0);
  assert.equal((await call(a.token, 0)).result.isError, true);
  assert.equal((await call(a.token, 8)).result.isError, true);
  const waiting = poll(a);
  await setImmediate();
  assert.equal((await manage('poll', a)).status, 409);
  await result(a, first.call.id, { ok: true });
  const second = await waiting;
  assert.equal(second.call.args.i, 1);
  assert.notEqual(second.call.id, first.call.id);
  const blocked = manage('poll', a);
  await setImmediate();
  await manage('end', a);
  assert.equal((await blocked).status, 410);
  const replies = await Promise.all(requests);
  assert.deepEqual(JSON.parse(replies[0].result.content[0].text), { ok: true });
  for (const reply of replies.slice(1))
    assert.equal(reply.result.isError, true);
});

test('abort and protocol cancellation settle pending calls and reject late responses', async () => {
  const { manage, share, poll, result, call, client } = setup();
  const a = await share();
  const abort = new AbortController();
  const request = call(a.token, 1, {}, abort.signal);
  const first = await poll(a);
  abort.abort();
  assert.equal((await request).result.isError, true);
  assert.equal((await result(a, first.call.id, {})).status, 409);
  const controller = new AbortController();
  const waiting = manage('poll', a, {}, controller.signal);
  await setImmediate();
  controller.abort();
  assert.equal((await waiting).status, 408);
  const next = call(a.token, 2);
  const second = await poll(a);
  const ack = await client(a.token, {
    method: 'notifications/cancelled',
    params: { requestId: 2 },
  });
  assert.equal(ack.status, 202);
  assert.equal((await next).result.isError, true);
  assert.equal((await result(a, second.call.id, {})).status, 409);
  await manage('end', a);
});

test('long polls and unanswered calls time out, idle or expired credentials cannot reconnect', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const { manage, share, call, poll, client, tools, result } = setup();
  const a = await share();
  const b = await share();
  const waiting = poll(a);
  await setImmediate();
  t.mock.timers.tick(20_000);
  assert.deepEqual(await waiting, { connected: false });
  const request = call(a.token, 1);
  const status = await poll(a);
  t.mock.timers.tick(60_000);
  const timedOut = (await request).result;
  assert.equal(timedOut.isError, true);
  assert.match(
    timedOut.content[0].text,
    /didn’t respond in time.*Check the original tab/
  );
  assert.equal((await result(a, status.call.id, {})).status, 409);
  for (let i = 0; i < 85; i++) {
    const heartbeat = manage('poll', a);
    await setImmediate();
    t.mock.timers.tick(20_000);
    assert.equal((await heartbeat).status, 200);
  }
  assert.equal((await client(b.token, tools)).status, 401);
  assert.equal((await client(a.token, tools)).status, 200);
  const expires = manage('poll', a);
  await setImmediate();
  t.mock.timers.tick(20_000);
  assert.equal((await expires).status, 410);
  assert.equal((await client(a.token, tools)).status, 401);
});

test('closing the desktop companion releases the waiting editor and revokes its grant', async () => {
  const { manage, client, tools } = setup();
  const pair = { desktop: 'chatgpt', channel: crypto.randomUUID() };
  const lease = await (await manage('share', pair)).json();
  const grant = await (await manage('attach', pair)).json();
  assert.ok((await manage('poll', lease)).ok);
  const pending = manage('poll', lease);
  await setImmediate();
  assert.equal((await manage('detach', { token: grant.token })).status, 200);
  assert.equal((await pending).status, 410);
  assert.equal((await client(grant.token, tools)).status, 401);
});

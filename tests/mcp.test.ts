import assert from 'node:assert/strict';
import test from 'node:test';
import { handleMcp } from '../src/remix/mcp.server.ts';
import {
  toolDefinitions,
  toolInstructions,
} from '../src/remix/toolDefinitions.ts';

const url = 'http://127.0.0.1:3010/mcp';
const headers = {
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json; charset=UTF-8',
};
const modern = '2026-07-28';
const name = toolDefinitions[0].name;

function rpc(method: string, params = {}, id: string | number = 0) {
  return { jsonrpc: '2.0', method, params, id };
}
function call(name: string, args: unknown) {
  return rpc('tools/call', { name, arguments: args });
}
function setup() {
  const calls: unknown[] = [];
  const tools: Parameters<typeof handleMcp>[1] = {
    connect: () => true,
    async call(id, name, args) {
      calls.push({ id, name, args });
      return { value: '🖋' };
    },
    cancel() {},
  };
  function send(body: unknown, extra = {}, signal?: AbortSignal) {
    return handleMcp(
      new Request(url, {
        method: 'POST',
        headers: { ...headers, ...extra },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        signal,
      }),
      tools
    );
  }
  return { calls, tools, send };
}

test('negotiates a stateless legacy MCP connection and advertises only editor tools', async () => {
  const { send, calls } = setup();
  for (const protocolVersion of [
    '2025-11-25',
    '2025-06-18',
    '2025-03-26',
    'older',
  ]) {
    const response = await send(
      rpc(
        'initialize',
        {
          protocolVersion,
          clientInfo: { name: 'test', version: '1' },
          capabilities: {},
        },
        'hello'
      )
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('mcp-session-id'), null);
    const { id, jsonrpc, result } = await response.json();
    assert.equal(jsonrpc, '2.0');
    assert.equal(id, 'hello');
    assert.equal(
      result.protocolVersion,
      protocolVersion === 'older' ? '2025-11-25' : protocolVersion
    );
    assert.deepEqual(result.capabilities, { tools: {} });
    assert.equal(result.serverInfo.name, 'gt.page');
    assert.equal(result.instructions, toolInstructions);
  }
  const ping = await send(rpc('ping'));
  assert.deepEqual(await ping.json(), { jsonrpc: '2.0', id: 0, result: {} });
  const list = await send(rpc('tools/list'), {
    'mcp-protocol-version': '2025-11-25',
  });
  const {
    result: { tools },
  } = await list.json();
  assert.deepEqual(tools, toolDefinitions);
  assert.deepEqual(calls, []);
});

test('discovers modern MCP and verifies mirrored metadata before invoking tools', async () => {
  const { send, calls } = setup();
  const meta = {
    'io.modelcontextprotocol/protocolVersion': modern,
    'io.modelcontextprotocol/clientCapabilities': {},
  };
  const http = {
    'mcp-protocol-version': modern,
    'mcp-method': 'server/discover',
  };
  const response = await send(rpc('server/discover', { _meta: meta }), http);
  const { result } = await response.json();
  assert.equal(result.resultType, 'complete');
  assert.ok(result.supportedVersions.includes(modern));
  assert.equal(
    result._meta['io.modelcontextprotocol/serverInfo'].name,
    'gt.page'
  );

  const request = rpc('tools/call', { _meta: meta, name });
  const mirrored = { ...http, 'mcp-method': 'tools/call' };
  for (const extra of [
    http,
    mirrored,
    { ...mirrored, 'mcp-name': 'wrong-name' },
    { ...mirrored, 'mcp-protocol-version': '2025-11-25' },
  ]) {
    const bad = await send(request, extra);
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error.code, -32020);
  }
  const unsupported = await send(request, {
    'mcp-protocol-version': '2099-01-01',
  });
  assert.equal((await unsupported.json()).error.code, -32022);
  assert.deepEqual(calls, []);
  const ok = await send(request, {
    ...mirrored,
    'mcp-name': '=?base64?' + Buffer.from(name).toString('base64') + '?=',
  });
  assert.equal((await ok.json()).result.resultType, 'complete');
  assert.deepEqual(calls, [{ id: 0, name, args: {} }]);
});

test('relays only declared tools, passes the caller id and returns JSON in text content', async () => {
  const { send, calls } = setup();
  const args = { example: '🖋', nested: [{ a: 1 }] };
  const result = await send({ ...call(name, args), id: 'abc' });
  assert.deepEqual(await result.json(), {
    jsonrpc: '2.0',
    id: 'abc',
    result: {
      content: [{ type: 'text', text: JSON.stringify({ value: '🖋' }) }],
    },
  });
  let deep: object = {};
  for (let i = 0; i < 64; i++) deep = { item: deep };
  for (const bad of [
    call('unknown', {}),
    call(name, 42),
    call(name, null),
    call(name, []),
    call(name, deep),
  ])
    assert.equal((await (await send(bad)).json()).error.code, -32602);
  assert.equal((await (await send(rpc('unknown'))).json()).error.code, -32601);
  assert.deepEqual(calls, [{ name, id: 'abc', args }]);
});

test('returns tab errors to the model and redacts server exception details', async () => {
  const { tools, send } = setup();
  tools.call = async () => ({ error: 'Unknown file.' });
  const failure = await (await send(call(name, {}))).json();
  assert.equal(failure.result.isError, true);
  assert.equal(failure.result.content[0].text, 'Unknown file.');
  tools.call = async () => {
    throw Error('secret');
  };
  const unexpected = await (await send(call(name, {}))).json();
  assert.equal(unexpected.result.isError, true);
  assert.doesNotMatch(JSON.stringify(unexpected), /secret/);
  tools.connect = () => false;
  assert.equal((await send(call(name, {}))).status, 401);
});

test('acknowledges notifications, ignores cancelled calls and disallows one-way edits', async () => {
  const { send, calls } = setup();
  for (const method of [
    'notifications/initialized',
    'notifications/cancelled',
  ]) {
    const response = await send({
      method,
      jsonrpc: '2.0',
      params: { requestId: 1 },
    });
    assert.equal(response.status, 202);
    assert.equal(await response.text(), '');
  }
  const request = call(name, {});
  assert.equal((await send({ ...request, id: undefined })).status, 400);
  assert.equal((await send(request, {}, AbortSignal.abort())).status, 408);
  assert.deepEqual(calls, []);
});

test('rejects batches, malformed input, wrong media types, oversized bodies and unimplemented streams', async () => {
  const { send, calls, tools } = setup();
  const request = call(name, {});
  for (const input of [
    [request],
    null,
    { ...request, id: null },
    { ...request, id: 0.5 },
    { ...request, jsonrpc: '1.0' },
    { ...request, params: [] },
  ])
    assert.equal((await send(input)).status, 400);
  assert.equal((await (await send('{')).json()).error.code, -32700);
  assert.equal(
    (await send(request, { 'content-type': 'text/plain' })).status,
    415
  );
  assert.equal(
    (await send(request, { accept: 'text/event-stream' })).status,
    406
  );
  assert.equal((await send('a'.repeat(1_500_001))).status, 413);
  assert.equal(
    (await send(request, { 'content-length': '1500001' })).status,
    413
  );
  const get = await handleMcp(new Request(url), tools);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
  assert.deepEqual(calls, []);
});

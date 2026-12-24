import assert from 'node:assert/strict'
import test from 'node:test'
import { handleMcp, McpToolError } from '../src/remix/mcp.server.ts'

const url = 'http://127.0.0.1:3010/mcp'
const headers = {
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json; charset=UTF-8',
}
const modern = '2026-07-28'
const proposal = {
  reply: 'Revised the heading style.',
  edits: [
    { file: 'page.css', find: 'red', content: 'blue' },
    { file: 'more.css', find: null, content: 'h2 { font-size: 32px; }' },
  ],
}

function rpc(method: string, params = {}, id: string | number = 0) {
  return { jsonrpc: '2.0', method, params, id }
}
function call(name: string, args: unknown) {
  return rpc('tools/call', { name, arguments: args })
}
function setup() {
  const calls: unknown[] = []
  const tools = {
    list() {
      calls.push('list')
      return ['Page.tsx', 'gt-grader.ts']
    },
    read(file: string, start?: number, count?: number) {
      calls.push([file, start, count])
      return 'export const accent = "🖋";'
    },
    propose(input: unknown) {
      calls.push(input)
      return 'Review the preview in gt.page.'
    },
  }
  function send(body: unknown, extra = {}, signal?: AbortSignal) {
    return handleMcp(
      new Request(url, {
        method: 'POST',
        headers: { ...headers, ...extra },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        signal,
      }),
      tools,
    )
  }
  return { calls, tools, send }
}

test('negotiates a stateless legacy MCP connection and advertises only editor tools', async () => {
  const { send, calls } = setup()
  for (const protocolVersion of ['2025-11-25', '2025-06-18', '2025-03-26', 'older']) {
    const response = await send(
      rpc(
        'initialize',
        {
          protocolVersion,
          clientInfo: { name: 'test', version: '1' },
          capabilities: {},
        },
        'hello',
      ),
    )
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('mcp-session-id'), null)
    const { id, jsonrpc, result } = await response.json()
    assert.equal(jsonrpc, '2.0')
    assert.equal(id, 'hello')
    assert.equal(
      result.protocolVersion,
      protocolVersion === 'older' ? '2025-11-25' : protocolVersion,
    )
    assert.deepEqual(result.capabilities, { tools: {} })
    assert.equal(result.serverInfo.name, 'gt.page')
  }
  const ping = await send(rpc('ping'))
  assert.deepEqual(await ping.json(), { jsonrpc: '2.0', id: 0, result: {} })
  const list = await send(rpc('tools/list'), {
    'mcp-protocol-version': '2025-11-25',
  })
  const {
    result: { tools },
  } = await list.json()
  assert.deepEqual(
    tools.map((tool: { name: string }) => tool.name),
    ['list_files', 'read_file', 'propose_edits'],
  )
  assert.deepEqual(tools[2].inputSchema.required, ['reply', 'edits'])
  assert.equal(tools[2].annotations.readOnlyHint, false)
  assert.deepEqual(calls, [])
})

test('discovers modern MCP and verifies mirrored metadata before invoking tools', async () => {
  const { send, calls } = setup()
  const meta = {
    'io.modelcontextprotocol/protocolVersion': modern,
    'io.modelcontextprotocol/clientCapabilities': {},
  }
  const http = {
    'mcp-protocol-version': modern,
    'mcp-method': 'server/discover',
  }
  const response = await send(rpc('server/discover', { _meta: meta }), http)
  const { result } = await response.json()
  assert.equal(result.resultType, 'complete')
  assert.ok(result.supportedVersions.includes(modern))
  assert.equal(result._meta['io.modelcontextprotocol/serverInfo'].name, 'gt.page')

  const request = rpc('tools/call', { _meta: meta, name: 'list_files' })
  const mirrored = { ...http, 'mcp-method': 'tools/call' }
  for (const extra of [
    http,
    mirrored,
    { ...mirrored, 'mcp-name': 'read_file' },
    { ...mirrored, 'mcp-protocol-version': '2025-11-25' },
  ]) {
    const bad = await send(request, extra)
    assert.equal(bad.status, 400)
    assert.equal((await bad.json()).error.code, -32020)
  }
  const unsupported = await send(request, {
    'mcp-protocol-version': '2099-01-01',
  })
  assert.equal((await unsupported.json()).error.code, -32022)
  assert.deepEqual(calls, [])
  const ok = await send(request, {
    ...mirrored,
    'mcp-name': '=?base64?bGlzdF9maWxlcw==?=',
  })
  assert.equal((await ok.json()).result.resultType, 'complete')
  assert.deepEqual(calls, ['list'])
})

test('reads virtual files by range and forwards a complete proposal in one call', async () => {
  const { send, calls } = setup()
  const files = await send(call('list_files', {}))
  assert.match(
    (await files.json()).result.content[0].text,
    /propose_edits.*\nPage\.tsx\ngt-grader\.ts/,
  )
  const read = await send(
    call('read_file', {
      file: 'grading/analyze.ts',
      fromLine: 1,
      lineCount: 27,
    }),
  )
  assert.match((await read.json()).result.content[0].text, /🖋/)
  const proposed = await send(call('propose_edits', proposal))
  assert.match((await proposed.json()).result.content[0].text, /preview/)
  assert.deepEqual(calls, ['list', ['grading/analyze.ts', 1, 27], proposal])
})

test('rejects malformed, out-of-range and unexpected arguments without dispatch', async () => {
  const { send, calls } = setup()
  const file = 'Page.tsx'
  for (const invalid of [
    call('list_files', { extra: true }),
    ...[
      { file: '../Page.tsx' },
      { file, fromLine: 0 },
      { file, lineCount: 1001 },
      { file, lineCount: 0.5 },
      { file, extra: true },
    ].map((a) => call('read_file', a)),
    ...[
      { ...proposal, extra: true },
      { ...proposal, edits: [] },
      { ...proposal, edits: Array(65).fill(proposal.edits[0]) },
      ...[
        { file, content: '' },
        { file, content: '', find: '' },
        { file, content: '', find: null, extra: true },
        { file: '/Page.tsx', find: null, content: '' },
      ].map((edit) => ({ ...proposal, edits: [edit] })),
    ].map((a) => call('propose_edits', a)),
  ]) {
    const response = await send(invalid)
    assert.equal((await response.json()).result.isError, true)
  }
  assert.equal((await (await send(call('unknown', {}))).json()).error.code, -32602)
  assert.equal((await (await send(rpc('unknown'))).json()).error.code, -32601)
  assert.deepEqual(calls, [])
})

test('exposes controlled tool errors and redacts private exception details', async () => {
  const { tools, send } = setup()
  for (const problem of [new McpToolError('Check the filename.'), new Error('secret')]) {
    tools.read = () => {
      throw problem
    }
    const response = await send(call('read_file', { file: 'Page.tsx' }))
    const { result } = await response.json()
    assert.equal(result.isError, true)
    assert.equal(
      result.content[0].text,
      problem instanceof McpToolError
        ? problem.message
        : 'Could not complete this gt.page request.',
    )
  }
})

test('acknowledges notifications, ignores cancelled calls and disallows one-way edits', async () => {
  const { send, calls } = setup()
  for (const method of ['notifications/initialized', 'notifications/cancelled']) {
    const response = await send({
      method,
      jsonrpc: '2.0',
      params: { requestId: 1 },
    })
    assert.equal(response.status, 202)
    assert.equal(await response.text(), '')
  }
  const request = call('propose_edits', proposal)
  assert.equal((await send({ ...request, id: undefined })).status, 400)
  assert.equal((await send(request, {}, AbortSignal.abort())).status, 408)
  assert.deepEqual(calls, [])
})

test('rejects batches, malformed input, wrong media types, oversized bodies and unimplemented streams', async () => {
  const { send, calls, tools } = setup()
  const request = call('propose_edits', proposal)
  for (const input of [
    [request],
    null,
    { ...request, id: null },
    { ...request, id: 0.5 },
    { ...request, jsonrpc: '1.0' },
    { ...request, params: [] },
  ])
    assert.equal((await send(input)).status, 400)
  assert.equal((await (await send('{')).json()).error.code, -32700)
  assert.equal((await send(request, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await send(request, { accept: 'text/event-stream' })).status, 406)
  assert.equal((await send('a'.repeat(1_500_001))).status, 413)
  assert.equal((await send(request, { 'content-length': '1500001' })).status, 413)
  const get = await handleMcp(new Request(url), tools)
  assert.equal(get.status, 405)
  assert.equal(get.headers.get('allow'), 'POST')
  assert.deepEqual(calls, [])
})

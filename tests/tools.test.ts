import assert from 'node:assert/strict'
import test from 'node:test'
import { createToolBridge } from '../src/remix/tools.server.ts'
import { claude } from '../src/remix/anthropic.server.ts'

const host = '127.0.0.1:3010'
const origin = 'http://' + host
const sources = {
  'Page.tsx': 'export default () => null',
  'gt-grader.ts': 'const max = 8;\ncheck(max);',
}
const proposed = {
  reply: 'Updated grading',
  edits: [{ file: 'gt-grader.ts', find: 'max = 8', content: 'max = 7' }],
}
function post(path: string, data: object, headers: Record<string, string> = {}) {
  return new Request(origin + path, {
    method: 'POST',
    headers: { host, origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
}
function setup() {
  const bridge = createToolBridge()
  const manage = (action: string, data: object = {}, headers = {}) =>
    bridge.manage(post('/auth/tools', { ...data, action }, headers))
  const client = (token: string, name: string, args: object = {}, headers = {}) =>
    bridge.mcp(
      post(
        '/mcp',
        {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        },
        { authorization: 'Bearer ' + token, ...headers },
      ),
    )
  const call = async (token: string, name: string, args: object = {}) =>
    (await (await client(token, name, args)).json()).result
  return { manage, client, call }
}

test('only an explicit local share allows MCP reads, with separate browser review credentials', async () => {
  const { manage, client, call } = setup()
  for (const headers of [
    { origin: 'null' },
    { origin: 'http://localhost:3333' },
    { host: 'evil.test' },
    { 'x-forwarded-host': host },
  ]) {
    assert.equal((await manage('share', { sources }, headers)).status, 403)
  }
  assert.equal(
    (
      await manage('share', {
        sources: { ...sources, '../secret.ts': 'private' },
      })
    ).status,
    400,
  )
  const link = await (await manage('share', { sources, doc: 'private draft' })).json()
  assert.notEqual(link.token, link.owner)
  assert.equal((await client(link.owner, 'list_files')).status, 401)
  assert.equal((await client(link.token, 'list_files', {}, { origin: 'null' })).status, 403)
  assert.equal((await manage('poll', { token: link.token, owner: link.token })).status, 410)
  const list = await call(link.token, 'list_files')
  assert.match(list.content[0].text, /gt-grader.ts/)
  assert.doesNotMatch(JSON.stringify(list), /private draft/)
  assert.equal((await call(link.token, 'read_file', { file: 'unknown.ts' })).isError, true)
  assert.equal(
    (await call(link.token, 'read_file', { file: 'gt-grader.ts', fromLine: 2 })).content[0].text,
    'check(max);',
  )
  await manage('end', link)
  assert.equal((await client(link.token, 'list_files')).status, 401)
})

test('proposals need browser review, can be declined, and never cross editor sessions', async () => {
  const { manage, call } = setup()
  const a = await (await manage('share', { sources })).json()
  const b = await (await manage('share', { sources })).json()
  const read = async (token: string) =>
    (await call(token, 'read_file', { file: 'gt-grader.ts' })).content[0].text
  const check = async () => (await (await manage('poll', a)).json()).proposal
  const propose = () => call(a.token, 'propose_edits', proposed)
  assert.equal((await propose()).isError, undefined)
  const pending = await check()
  assert.deepEqual(pending.files, ['gt-grader.ts'])
  assert.equal(await read(a.token), sources['gt-grader.ts'])
  assert.equal((await propose()).isError, true)
  assert.equal((await manage('preview', { ...b, id: pending.id })).status, 409)
  await manage('decline', { ...a, id: pending.id })
  assert.equal(await check(), undefined)
  await propose()
  assert.equal((await manage('preview', { ...a, id: pending.id })).status, 409)
  const update = await (await manage('preview', { ...a, id: (await check()).id })).json()
  assert.equal(update.sources['gt-grader.ts'], 'const max = 7;\ncheck(max);')
  assert.equal(await read(a.token), update.sources['gt-grader.ts'])
  assert.equal(await read(b.token), sources['gt-grader.ts'])
  assert.equal((await propose()).isError, true)
  await manage('end', a)
  await manage('end', b)
})

test('abandoned and expired connections reject even authenticated tools', async (t) => {
  const { manage, client } = setup()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const a = await (await manage('share', { sources })).json()
  const b = await (await manage('share', { sources })).json()
  for (let i = 0; i < 29; i++) {
    now += 60_000
    assert.equal((await manage('poll', a)).status, 200)
  }
  assert.equal((await client(b.token, 'list_files')).status, 401)
  assert.equal((await client(a.token, 'list_files')).status, 200)
  now += 60_000
  assert.equal((await client(a.token, 'list_files')).status, 401)
})

test('Claude uses only an explicit key and the same validated edit format as ChatGPT', async (t) => {
  const requests: Request[] = []
  t.mock.method(globalThis, 'fetch', async (input: string, options: RequestInit) => {
    requests.push(new Request(input, options))
    return Response.json({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: JSON.stringify(proposed) }],
    })
  })
  const data = {
    action: 'edit',
    model: 'claude-test',
    key: 'ephemeral-test',
    history: [],
    sources,
    prompt: 'Adjust the score',
    doc: 'private draft',
  }
  const send = (input: object, headers = {}) => claude(post('/auth/claude', input, headers))
  assert.equal((await send(data, { origin: 'https://other.example' })).status, 403)
  assert.equal((await send({ ...data, key: undefined })).status, 400)
  assert.equal((await send({ ...data, sources: {} })).status, 400)
  assert.equal(requests.length, 0)
  const response = await send(data)
  const result = await response.json()
  assert.equal(result.sources['gt-grader.ts'], 'const max = 7;\ncheck(max);')
  assert.equal(requests[0]!.headers.get('x-api-key'), data.key)
  assert.doesNotMatch(await requests[0]!.text(), /ephemeral-test|private draft/)
  assert.doesNotMatch(JSON.stringify(result), /ephemeral-test|private draft/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

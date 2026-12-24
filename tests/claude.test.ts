import assert from 'node:assert/strict'
import test from 'node:test'
import { askClaude, ClaudeError, listClaudeModels } from '../src/remix/claude.server.ts'
import type { ModelInput } from '../src/remix/edits.ts'

const key = 'example-secret'
const signal = new AbortController().signal
const input: ModelInput = {
  model: 'claude-example',
  instructions: 'Customize the editor.',
  messages: [
    { role: 'user', content: 'Editor source files' },
    { role: 'user', content: 'Add a rule.' },
    { role: 'assistant', content: 'Added it.' },
    { role: 'user', content: 'Highlight in blue.' },
  ],
  schema: { type: 'object', additionalProperties: false },
}
const answer = { reply: 'Added a rule. 🖊', edits: [] }
const block = { type: 'text', text: JSON.stringify(answer) }

test('Claude lists available structured-output models in provider order', async (t) => {
  const data = [
    {
      id: 'claude-b',
      display_name: 'Claude B',
      capabilities: { structured_outputs: { supported: true } },
    },
    {
      id: 'claude-old',
      display_name: 'Older model',
      capabilities: { structured_outputs: { supported: false } },
    },
    { id: 'claude-a', display_name: 'Claude A' },
    { id: 'claude-no-label' },
    { id: '../path', display_name: 'Bad model' },
    null,
  ]
  const get = t.mock.method(globalThis, 'fetch', async () => Response.json({ data }))
  assert.deepEqual(await listClaudeModels(key, signal), [
    { id: 'claude-b', name: 'Claude B' },
    { id: 'claude-a', name: 'Claude A' },
  ])
  const [url, init] = get.mock.calls[0]!.arguments
  assert.equal(url, 'https://api.anthropic.com/v1/models?limit=1000')
  assert.equal(init?.method, 'GET')
  assert.equal(init?.body, undefined)
  assert.equal(new Headers(init?.headers).get('x-api-key'), key)
})

test('Claude sends only the edit protocol and reads the completed structured answer', async (t) => {
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      stop_reason: 'end_turn',
      content: [{ type: 'thinking', thinking: 'hidden' }, block],
    }),
  )
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
            controller.close()
          },
        }),
      ),
  )
  const extra = {
    ...input,
    document: 'private',
    endpoint: 'https://example.com',
  }
  assert.deepEqual(await askClaude(key, extra, signal), answer)
  const [url, init] = post.mock.calls[0]!.arguments
  assert.equal(url, 'https://api.anthropic.com/v1/messages')
  assert.equal(init?.method, 'POST')
  assert.equal(init?.signal, signal)
  assert.equal(init?.redirect, 'error')
  assert.equal(init?.cache, 'no-store')
  const headers = new Headers(init?.headers)
  assert.equal(headers.get('x-api-key'), key)
  assert.equal(headers.get('anthropic-version'), '2026-10-21')
  assert.equal(headers.get('content-type'), 'application/json')
  const body = init?.body
  assert.ok(typeof body === 'string')
  assert.deepEqual(JSON.parse(body), {
    model: input.model,
    system: input.instructions,
    messages: input.messages,
    max_tokens: 8192,
    output_config: { format: { type: 'json_schema', schema: input.schema } },
  })
})

test('Claude rejects refusals, partial results and malformed responses', async (t) => {
  const replies = [
    { stop_reason: 'refusal', content: [block] },
    { stop_reason: 'max_tokens', content: [block] },
    { stop_reason: 'end_turn', content: [block, block] },
    { stop_reason: 'end_turn', content: [] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'broken {' }] },
  ]
  t.mock.method(globalThis, 'fetch', async () => Response.json(replies.shift() ?? {}))
  for (let i = replies.length; i > 0; i--)
    await assert.rejects(askClaude(key, input, signal), ClaudeError)
  await assert.rejects(listClaudeModels(key, signal), ClaudeError)
})

test('Claude rejects invalid credentials locally and redacts upstream details', async (t) => {
  let status = 401
  const get = t.mock.method(globalThis, 'fetch', async () => {
    if (!status) throw new Error(key)
    return new Response(key, { status })
  })
  for (const bad of ['', 'invalid key', 'x\r\ny', 'x'.repeat(1025)])
    await assert.rejects(listClaudeModels(bad, signal), { status: 401 })
  assert.equal(get.mock.callCount(), 0)
  for (status of [401, 403, 429, 500, 529, 0]) {
    await assert.rejects(listClaudeModels(key, signal), (e) => {
      assert.ok(e instanceof ClaudeError)
      assert.equal(e.status, status === 529 ? 503 : status === 500 || status === 0 ? 502 : status)
      assert.ok(!e.message.includes(key))
      return true
    })
  }
})

test('Claude bounds streamed responses and stops reading on cancellation', async (t) => {
  const controller = new AbortController()
  const cancelled = t.mock.fn(() => {})
  let oversized = true
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(stream) {
            if (oversized) stream.enqueue(new Uint8Array(1024 * 1024 + 1))
            else controller.abort()
          },
          cancel: cancelled,
        }),
      ),
  )
  await assert.rejects(listClaudeModels(key, signal), /too large/)
  oversized = false
  await assert.rejects(askClaude(key, input, controller.signal), {
    name: 'AbortError',
  })
  await assert.rejects(listClaudeModels(key, controller.signal), {
    name: 'AbortError',
  })
  assert.equal(get.mock.callCount(), 2)
  assert.equal(cancelled.mock.callCount(), 2)
})

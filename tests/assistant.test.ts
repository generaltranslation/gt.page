import assert from 'node:assert/strict'
import test from 'node:test'
import type { Socket } from 'node:net'
import { isLocalRequest, parseRequest, parseSuggestion } from '../src/remix/assistant.server.ts'

const sources = { 'Page.tsx': 'export function Page() { return <p>One</p> }', 'page.css': 'a b a' }

test('only forwards prompt and editor files to the assistant', () => {
  const request = { prompt: 'Use larger headings', sources }
  assert.deepEqual(parseRequest({ ...request, document: 'private' }), request)
  for (const name of ['/Page.tsx', 'src/../Page.tsx', '.env', 'README.md', 'a\\b.ts']) {
    assert.throws(() => parseRequest({ prompt: 'test', sources: { [name]: 'no' } }))
  }
  assert.throws(() => parseRequest({ prompt: 'x'.repeat(6001), sources }))
  assert.throws(() => parseRequest({ prompt: 'x', sources: { 'a.ts': [] } }))
})

test('checks sequential replacements literally, including dollar signs and new files', () => {
  const edits = [
    { file: 'Page.tsx', before: 'One', after: '$&' },
    { file: 'Page.tsx', before: '$&', after: 'Two' },
    { file: 'ui/Control.tsx', before: '', after: 'export const a = 1' },
  ]
  const result = { summary: 'Changed display', edits }
  assert.deepEqual(parseSuggestion('```json\n' + JSON.stringify(result) + '\n```', sources), result)
  assert.match(sources['Page.tsx'], /One/)
})

test('rejects unsafe filenames, ambiguous or missing targets and overwriting existing files', () => {
  for (const [file, before] of [
    ['/outside.ts', ''],
    ['page.css', 'a'],
    ['page.css', ''],
    ['a.ts', 'missing'],
    ['Page.tsx', 'nope'],
  ]) {
    const reply = JSON.stringify({ summary: 'change', edits: [{ file, before, after: 'x' }] })
    assert.throws(() => parseSuggestion(reply, sources))
  }
  assert.throws(() => parseSuggestion('explanation before the JSON', sources))
})

test('protects the assistant route against cross-origin and non-loopback requests', () => {
  const host = '127.0.0.1:3010'
  const socket = { localPort: 3010, remoteAddress: '127.0.0.1' } as Socket
  const req = { method: 'POST', socket, headers: { host, origin: 'http://' + host } }
  assert.ok(isLocalRequest(req))
  assert.ok(isLocalRequest({ ...req, method: 'GET', headers: { host } }))
  assert.ok(!isLocalRequest({ ...req, headers: { host } }))
  assert.ok(!isLocalRequest({ ...req, headers: { host, origin: 'null' } }))
  assert.ok(!isLocalRequest({ ...req, headers: { host, origin: 'http://localhost:3010' } }))
  assert.ok(
    !isLocalRequest({ ...req, headers: { host: 'bad.test:3010', origin: 'http://bad.test:3010' } }),
  )
  assert.ok(!isLocalRequest({ ...req, socket: { ...socket, remoteAddress: '10.0.0.1' } as Socket }))
})

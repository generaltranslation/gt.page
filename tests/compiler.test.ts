import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { compile, type Sources } from '../src/remix/compiler.ts'

test('compiles the linked standalone scorer, worker and UI without using the host environment', async (t) => {
  const files: Sources = {
    'gt-grader.ts': readFileSync('node_modules/gt-grader/dist/grade.ts', 'utf8'),
  }
  for (const dir of ['editor', 'grading']) {
    for (const filename of readdirSync('src/' + dir)) {
      files[(dir === 'editor' ? '' : 'grading/') + filename] = readFileSync(
        'src/' + dir + '/' + filename,
        'utf8',
      )
    }
  }
  const vendor = t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/vendor.js')
    return new Response('// test registry\n')
  })
  const first = await compile(files)
  assert.equal(first.css, files['page.css'])
  assert.doesNotMatch(first.js, /import\.meta\.url/)
  assert.match(first.js, /new Worker\(url\)/)
  assert.match(first.js, /class Grader/)
  const changed = await compile({ ...files, 'page.css': '.paper {color:blue}' })
  assert.equal(changed.css, '.paper {color:blue}')
  assert.equal(vendor.mock.callCount(), 1)
  await assert.rejects(compile({ 'Page.tsx': 'const nope = <' }))
})

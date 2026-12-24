import test from 'node:test'
import assert from 'node:assert/strict'
import { makeDocument, plaintext, readFile, starterDocs } from '../src/documents.ts'
import { schema } from '../src/editor/schema.ts'

test('starter drafts and empty documents are valid ProseMirror documents', () => {
  for (const doc of [...starterDocs(), makeDocument()]) schema.nodeFromJSON(doc.content).check()
})
test('import preserves text and formatting and assigns an independent document ID', async () => {
  const [sample] = starterDocs()
  const imported = await readFile(new File([JSON.stringify(sample)], 'backup.json'))
  assert.notEqual(imported.id, sample.id)
  assert.equal(imported.title, sample.title)
  assert.equal(plaintext(imported), plaintext(sample))
  assert.ok(schema.nodeFromJSON(imported.content).eq(schema.nodeFromJSON(sample.content)))
  const plain = await readFile(new File(['Hi 👋\r\ncafé'], 'essay.txt'))
  assert.equal(plain.title, 'essay')
  assert.equal(plaintext(plain), 'Hi 👋\n\ncafé')
})
test('rejects malformed backups before storing them', async () => {
  for (const content of [
    { type: 'paragraph' },
    { type: 'doc', content: [{ type: 'heading', attrs: { level: 42 } }] },
    { type: 'doc', content: [{ type: 'text', text: 'outside a paragraph' }] },
  ]) {
    const file = new File([JSON.stringify({ title: 'Bad', content })], 'test.json')
    await assert.rejects(readFile(file))
  }
})

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeDocument,
  plaintext,
  readDocument,
  readFile,
  starterDocs,
} from '../src/library/documents.ts';
import { schema } from '../src/editor/schema.ts';
import { isBlankPage } from '../src/editor/pageDocument.ts';

test('starter drafts and empty documents are valid ProseMirror documents', () => {
  const docs = starterDocs();
  assert.equal(docs[0]?.title, '');
  assert.deepEqual(docs[0]?.content, makeDocument().content);
  assert.ok(docs[0] && isBlankPage(docs[0].content));
  assert.ok(docs.slice(1).every((doc) => !isBlankPage(doc.content)));
  for (const doc of docs) schema.nodeFromJSON(doc.content).check();
});

function backup(data: unknown) {
  return readFile(new File([JSON.stringify(data)], 'backup.json'));
}

test('untitled and named files both start with a normal paragraph', async () => {
  for (const doc of [makeDocument(), makeDocument('Draft')]) {
    const imported = await backup(doc);
    assert.equal(imported.title, doc.title);
    assert.equal(plaintext(imported), '');
    assert.ok(isBlankPage(imported.content));
    assert.deepEqual(imported.content.content, [{ type: 'paragraph' }]);
  }
  const { content } = makeDocument();
  for (const data of [{ content }, { title: '  ', content }]) {
    const imported = await backup(data);
    assert.equal(imported.title.trim(), '');
    assert.deepEqual(imported.content.content, [{ type: 'paragraph' }]);
  }
});

test('legacy drafts, snapshots and backups preserve their visible title once', async () => {
  const { content } = await readFile(new File(['Opening.'], 'essay.txt'));
  const legacy = {
    id: 'draft',
    title: 'Café 🌲',
    content,
    createdAt: 1,
    updatedAt: 2,
  };
  const restored = readDocument(legacy);
  assert.equal(restored.id, legacy.id);
  assert.equal(restored.updatedAt, legacy.updatedAt);
  assert.equal(restored.content.content?.[0]?.type, 'title');
  assert.equal(plaintext(restored), 'Café 🌲\n\nOpening.');
  assert.deepEqual(readDocument(restored), restored);
  assert.deepEqual((await backup(legacy)).content, restored.content);
  const renamed = { ...restored, title: 'Revision' };
  assert.equal(plaintext(await backup(renamed)), plaintext(restored));
  assert.equal(plaintext(await backup({ ...renamed, content })), 'Opening.');
});

test('import preserves text and formatting and assigns an independent document ID', async () => {
  const [, sample] = starterDocs();
  assert.ok(sample);
  const imported = await backup(sample);
  assert.notEqual(imported.id, sample.id);
  assert.equal(imported.title, sample.title);
  assert.equal(plaintext(imported), plaintext(sample));
  assert.ok(
    schema
      .nodeFromJSON(imported.content)
      .eq(schema.nodeFromJSON(sample.content))
  );
  const plain = await readFile(new File(['Hi 👋\r\ncafé'], 'essay.txt'));
  assert.equal(plain.title, 'essay');
  assert.equal(plaintext(plain), 'Hi 👋\n\ncafé');
});
test('rejects malformed backups before storing them', async () => {
  await assert.rejects(backup({ ...makeDocument(), title: 42 }));
  await assert.rejects(backup({ ...makeDocument(), formatVersion: 99 }));
  for (const content of [
    { type: 'paragraph' },
    { type: 'doc', content: [{ type: 'heading', attrs: { level: 42 } }] },
    { type: 'doc', content: [{ type: 'text', text: 'outside a paragraph' }] },
  ]) {
    await assert.rejects(backup({ title: 'Bad', content }));
  }
});

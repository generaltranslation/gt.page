import test from 'node:test';
import assert from 'node:assert/strict';
import { documentName } from '../src/library/documentName.ts';
import {
  documentFormat,
  documentVersion,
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

const node = schema.node.bind(schema);
const text = schema.text.bind(schema);

test('automatic names follow edits and stay automatic after a backup', async () => {
  const blank = makeDocument();
  const opening = (line: string) =>
    node('doc', null, node('paragraph', null, text(line))).toJSON();
  assert.equal(documentName(blank), 'Untitled');
  const draft = { ...blank, content: opening('A walk') };
  assert.equal(documentName(draft), 'A walk');
  const restored = await backup(draft);
  assert.equal(restored.title, '');
  const content = opening('  A   walk through the woods in winter');
  const edited = { ...restored, content };
  assert.equal(documentName(edited), 'A walk through the woods in');
  assert.equal(documentName({ ...edited, content: blank.content }), 'Untitled');

  // Renaming to the current suggestion still pins the name.
  const named = { ...draft, title: documentName(draft), content };
  assert.equal(documentName(named), 'A walk');
  assert.equal(documentName({ ...named, title: '' }), documentName(edited));
});

test('names use the first nonempty line across marks and nested blocks', () => {
  const line = node('paragraph', null, [
    text('Sun'),
    text('rise', [schema.mark('strong')]),
    text(' 🌄'),
    node('hard_break'),
    text('Later that day'),
  ]);
  const body = node('doc', null, [
    node('paragraph'),
    node('bullet_list', null, node('list_item', null, line)),
  ]);
  assert.equal(documentName(makeDocument('', body.toJSON())), 'Sunrise 🌄');
});

test('long automatic names end at a word or grapheme boundary', () => {
  const prefix = 'a'.repeat(79);
  for (const line of [prefix + ' lake', prefix + '👩‍🚀']) {
    const body = node('doc', null, node('paragraph', null, text(line)));
    const draft = makeDocument('', body.toJSON());
    assert.equal(documentName(draft), prefix);
    assert.equal(documentName({ ...draft, title: line }), line);
  }
});

test('a full opening heading yields to the first nonempty Title block', () => {
  const heading = 'What we found on the way home';
  const title = 'A field guide to the northern lakes';
  const first = node('heading', null, text(heading));
  const body = node('doc', null, [
    first,
    node('title'),
    node('title', null, text(title)),
    node('title', null, text('Another title')),
  ]);
  const draft = makeDocument('', node('doc', null, first).toJSON());
  assert.equal(documentName(draft), heading);
  assert.equal(documentName({ ...draft, content: body.toJSON() }), title);
  assert.equal(documentName(makeDocument(' Notes ', body.toJSON())), 'Notes');
});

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

test('version 3 drafts and backups keep their MDX source and separate title', async () => {
  const content = node('doc', { format: 'mdx' }, [
    node('mdx_block', null, text('<Note>Read me</Note>')),
    node('paragraph', null, text('<Icon />', [schema.mark('mdx_inline')])),
  ]).toJSON();
  const draft = { ...makeDocument('Guide', content), formatVersion: 3 };
  const opened = readDocument(draft);
  assert.ok(opened.formatVersion > draft.formatVersion);
  assert.deepEqual(opened, { ...draft, formatVersion: documentVersion });
  assert.deepEqual(readDocument(opened), opened);
  const restored = await backup(draft);
  assert.equal(restored.formatVersion, documentVersion);
  assert.equal(restored.title, draft.title);
  assert.deepEqual(restored.content, content);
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

test('file indicators preserve import formats across renaming and backup restore', async () => {
  for (const [extension, expected] of [
    ['MD', 'md'],
    ['markdown', 'md'],
    ['mdx', 'mdx'],
    ['txt', 'txt'],
  ] as const) {
    const doc = await readFile(new File(['Hello'], 'draft.' + extension));
    assert.equal(documentFormat(doc), expected);
    assert.equal(
      documentFormat(await backup({ ...doc, title: 'Changed' })),
      expected
    );
  }
  const legacy = makeDocument('Readme', {
    ...makeDocument().content,
    attrs: { format: 'mdx' },
  });
  assert.equal(documentFormat(legacy), 'mdx');
  assert.equal(documentFormat(legacy, 'README.md'), 'md');
  assert.equal(documentFormat(makeDocument('Name.mdx')), undefined);
  assert.equal(
    documentFormat(
      await backup({ ...makeDocument(), importFormat: 'unknown' })
    ),
    undefined
  );
});

test('a Markdown file is marked as MDX only while it contains JSX', async () => {
  const format = async (source: string, githubName?: string) =>
    documentFormat(await readFile(new File([source], 'draft.md')), githubName);
  for (const source of [
    'Hello',
    '| a |\n|---|\n| b |',
    '<details>\n\nMore\n\n</details>',
    'Press <kbd>K</kbd>',
  ])
    assert.equal(await format(source), 'md', source);
  for (const source of ['<Card title="A" />', '- <Card>\n  A\n  </Card>']) {
    assert.equal(await format(source), 'mdx', source);
    assert.equal(await format(source, 'README.md'), 'mdx', source);
  }

  // Inserting HTML through the JSX editor also creates a component node.
  const draft = await readFile(new File([''], 'draft.md'));
  const block = (name: string, open: string) => ({
    ...draft,
    content: {
      type: 'doc',
      content: [{ type: 'mdx_component', attrs: { name, open } }],
    },
  });
  assert.equal(documentFormat(block('details', '<details>')), 'md');
  assert.equal(documentFormat(block('div', '<div style={{}}>')), 'mdx');
  assert.equal(documentFormat(block('', '<>')), 'mdx');
});

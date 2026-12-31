import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { makeDocument, readMarkdownFile } from '../src/library/documents.ts';
import { githubDiff, githubText } from '../src/library/githubChanges.ts';

async function edit(original: string, edited: string, name = 'README.md') {
  const doc = await readMarkdownFile(name, edited.replace(/^\uFEFF/, ''));
  return githubText(doc, name, original);
}

test('an untouched GitHub file keeps its exact source, including the BOM and EOF', async () => {
  for (const source of [
    '',
    '\r\n',
    '\uFEFF\r\nTitle\r\n=====\r\n\r\n  + __one__\r\n  + _two_\r\n',
    'See <https://example.com> or [this][page].\n\n[page]: ./README.md',
    '~~~js\nfoo()\n~~~\n\n',
  ]) {
    assert.equal(await edit(source, source), source);
  }
});

test('a small edit preserves nearby Markdown syntax, spacing and mixed line endings', async () => {
  const source =
    '\uFEFFTitle\r\n=====\r\n\r\n\r\n* _one_\n* __two__\n\nOld text.\n\n~~~ts\r\nfoo()\r\n~~~';
  const updated = source.replace('Old text.', 'New text.');
  assert.equal(await edit(source, updated, 'notes.markdown'), updated);
  assert.equal(
    await edit(source, updated.replace('New text.', 'One.\n\nTwo.')),
    updated.replace('New text.', 'One.\r\n\r\nTwo.')
  );
});

test('inserting and deleting blocks keeps the untouched source and trailing lines', async () => {
  const original = 'Title\n=====\n\n__hello__\n\n* one\n* two\n\n';
  const edited =
    '# New\n\nTitle\n=====\n\n__hello__\n\nExtra\n\n* one\n* two\n\nEnd\n\n';
  assert.equal(await edit(original, edited), edited);
  assert.equal(await edit(edited, original), original);
  assert.equal(await edit('', 'Hello'), 'Hello');
  assert.equal(await edit('Hello\r\n', ''), '\r\n');
  assert.equal(await edit('Hello\r\n', 'Hello\nWorld\n'), 'Hello\r\nWorld\r\n');
  const fence = '# Title\r\n\r\n~~~js\r\nexample()\r\n';
  const updated = fence.replace('Title', 'Updated');
  assert.equal(await edit(fence, updated), updated);
});

test('changing block types or deleting a heading keeps adjacent paragraphs separate', async () => {
  const original = 'One\n## Two\nThree';
  for (const updated of ['One\n\nTwo\n\nThree', 'One\n\nThree']) {
    assert.equal(await edit(original, updated), updated);
  }
});

test('single text edits preserve setext headings, list markers and unaffected inline syntax', async () => {
  const source = 'Original\n========\n\n* _one_\n* two\n* __three__\n';
  for (const updated of [
    source.replace('Original', 'New'),
    source.replace('two', 'revised'),
  ]) {
    assert.equal(await edit(source, updated), updated);
  }
});

test('reviewing a committed editor title and empty paragraphs does not generate new changes', async () => {
  const doc = makeDocument('', {
    type: 'doc',
    content: [
      { type: 'paragraph' },
      { type: 'title', content: [{ type: 'text', text: 'Résumé' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'A paragraph.' }] },
      { type: 'paragraph' },
    ],
  });
  for (const original of [
    undefined,
    '\uFEFF# Title\r\n\r\nBody\r\n',
    'Title\n=====',
  ]) {
    const committed = await githubText(doc, 'README.md', original);
    assert.equal(await githubText(doc, 'README.md', committed), committed);
  }
});

test('nested images in separate GitHub edits share one set of reference names', async () => {
  const original = '> Before\n\nUnchanged\n\n<Card>After</Card>\n';
  const edited =
    '> ![sky](data:image/png;base64,ABCD)\n\nUnchanged\n\n' +
    '<Card>\n\n![sun](data:image/png;base64,EFGH)\n\n</Card>\n';
  const doc = makeDocument('', parseMarkdown(edited, 'source')!.toJSON());
  assert.equal(
    await githubText(doc, 'guide.mdx', original),
    '> ![sky][image-1]\n\nUnchanged\n\n<Card>\n\n![sun][image-2]\n\n</Card>\n\n' +
      '[image-1]: data:image/png;base64,ABCD\n\n[image-2]: data:image/png;base64,EFGH\n'
  );
});

test('MDX components stay literal and prose uses the destination extension', async () => {
  const doc = makeDocument('', {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: '{hello}' }] },
    ],
  });
  assert.equal(await githubText(doc, 'draft.MDX'), '\\{hello\\}\n');
  assert.equal(await githubText(doc, 'draft.mdx', 'Old'), '\\{hello\\}');
  for (const filename of ['draft.md', 'draft.markdown']) {
    assert.equal(await githubText(doc, filename), '{hello}\n');
  }
  const source =
    "import Card from './card'\r\n\r\n<Card count={3} />\r\n\r\nold\r\n";
  const updated = source.replace('old', 'new');
  assert.equal(await edit(source, updated, 'guide.mdx'), updated);
});

test('diff shows the actual changed lines, internal blank lines, and nearby context', () => {
  assert.deepEqual(githubDiff('same\n', 'same\n'), []);
  assert.deepEqual(githubDiff('', 'first\n\nlast\n'), [
    { kind: 'added', text: 'first' },
    { kind: 'added', text: '' },
    { kind: 'added', text: 'last' },
  ]);
  const source = '1\r\n2\r\n3\r\n4\r\nold\r\n6\r\n7\r\n8\r\n9';
  assert.deepEqual(githubDiff(source, source.replace('old', 'new')), [
    { kind: 'gap', text: '…' },
    { kind: 'same', text: '2' },
    { kind: 'same', text: '3' },
    { kind: 'same', text: '4' },
    { kind: 'removed', text: 'old' },
    { kind: 'added', text: 'new' },
    { kind: 'same', text: '6' },
    { kind: 'same', text: '7' },
    { kind: 'same', text: '8' },
    { kind: 'gap', text: '…' },
  ]);
});

test('large previews are bounded and flag omitted lines', () => {
  const preview = githubDiff('', 'line\n'.repeat(10_000));
  assert.ok(preview.length <= 501);
  assert.ok(preview.some((line) => line.kind === 'gap'));
});

test('diff distinguishes changes to just the line endings and final newline', () => {
  assert.deepEqual(githubDiff('line\r\n', 'line\n'), [
    { kind: 'removed', text: 'line␍␊' },
    { kind: 'added', text: 'line␊' },
  ]);
  assert.deepEqual(githubDiff('line', 'line\n'), [
    { kind: 'removed', text: 'line' },
    { kind: 'added', text: 'line␊' },
  ]);
});

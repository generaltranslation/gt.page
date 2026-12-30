import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from 'prosemirror-state';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { schema } from '../src/editor/schema.ts';
import { serializeMarkdown } from '../src/editor/serializeMarkdown.ts';
import { makeDocument, starterDocs } from '../src/library/documents.ts';
import { markdown } from '../src/library/markdown.ts';

function roundTrip(source: string) {
  const doc = parseMarkdown(source, 'mdx')!;
  doc.check();
  const text = serializeMarkdown(doc);
  assert.equal(text, source);
  assert.ok(doc.eq(parseMarkdown(text, 'mdx')!));
  return doc;
}

test('visual edits to a tab preserve its fences, container and sibling tabs in MDX source and download', async () => {
  const source = [
    "<Tabs items={['npm', 'yarn']}>",
    '  <Tab value="npm">',
    '    ```bash',
    '    npm install package',
    '    ```',
    '  </Tab>',
    '',
    '  <Tab value="yarn">',
    '    ```bash',
    '    yarn add package',
    '    ```',
    '  </Tab>',
    '</Tabs>',
  ].join('\n');
  const doc = roundTrip(source);
  const tabs = doc.child(0);
  assert.equal(tabs.type, schema.nodes.mdx_component);
  assert.equal(serializeMarkdown(tabs), source);
  assert.equal(
    serializeMarkdown(tabs.child(1)),
    '<Tab value="yarn">\n  ```bash\n  yarn add package\n  ```\n</Tab>'
  );
  const { tr } = EditorState.create({ doc });
  const start = 3 + 'npm install '.length;
  const edited = tr.insertText('example', start, start + 'package'.length).doc;
  const expected = source.replace('npm install package', 'npm install example');
  assert.equal(serializeMarkdown(edited), expected);
  assert.ok(edited.eq(parseMarkdown(expected, 'mdx')!));
  assert.equal(
    await markdown(
      makeDocument('', edited.toJSON()),
      async () => assert.fail(),
      'mdx'
    ),
    expected + '\n'
  );
});

test('editing an inline component keeps parent formatting out of its source and escapes new prose', () => {
  const tag = '<Ui.Badge tone={ok ? "yes" : "no"}>{label} *here*</Ui.Badge>';
  const doc = roundTrip('Read **' + tag + '** now.');
  const span = doc.child(0).child(1);
  assert.equal(span.type, schema.nodes.mdx_span);
  assert.equal(serializeMarkdown(span), tag);
  const changed = span.type.create(span.attrs, schema.text('copy {1} <Two>'));
  assert.equal(
    serializeMarkdown(changed),
    tag.replace('{label} *here*', 'copy \\{1\\} \\<Two\\>')
  );
});

test('fragments and multiline attributes keep their JSX source without evaluating expressions', () => {
  for (const source of [
    '<>\n  <Card\n    onClick={() => { throw new Error() }}\n  >\n    A **title**\n  </Card>\n</>',
    '<Example {...props} />',
    '<Empty>\n\n</Empty>',
    '<Note>Read <Link href={url}>more</Link>.</Note>',
  ])
    roundTrip(source);
});

test('editing compact and self-closing wrappers never drops inserted content', () => {
  const short = roundTrip('<Card title="Title">Body</Card>').child(0);
  const next = schema.node('paragraph', null, schema.text('More'));
  const expanded = short.type.create(short.attrs, [short.child(0), next]);
  const source = serializeMarkdown(expanded);
  assert.equal(source, '<Card title="Title">\n\nBody\n\nMore\n\n</Card>');
  assert.equal(roundTrip(source).child(0).childCount, 2);
  const leaf = roundTrip('<X data={obj} />').child(0);
  const withBody = leaf.type.create(leaf.attrs, next);
  const output = serializeMarkdown(withBody);
  assert.equal(roundTrip(output).textContent, 'More');
  assert.ok(output.endsWith('</X>'));
});

test('the offline source view leaves the sample image local, while export embeds it', async () => {
  const draft = starterDocs()[1]!;
  const source = serializeMarkdown(schema.nodeFromJSON(draft.content));
  assert.ok(source.endsWith('[image-1]: /landscape.svg'));
  const data = 'data:image/svg+xml;base64,PHN2Zy8+';
  assert.equal(
    await markdown(draft, async () => data, 'mdx'),
    source.replace('/landscape.svg', data) + '\n'
  );
});

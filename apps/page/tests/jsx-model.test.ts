import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from 'prosemirror-state';
import {
  parseJsxSpan,
  parseMarkdown,
  upgradeJsx,
} from '../src/editor/markdown.ts';
import { schema } from '../src/editor/schema.ts';
import { project } from '../src/grading/document.ts';

test('MDX, JSX paste and Markdown pages with JSX attributes expose editable tab content', () => {
  const source = [
    "<Tabs items={['npm', 'yarn']}>",
    '  <Tab value="npm">',
    '    ```bash',
    '    npm i',
    '    ```',
    '  </Tab>',
    '',
    '  <Tab value="yarn">Install **Yarn**</Tab>',
    '</Tabs>',
  ].join('\n');
  for (const mode of ['mdx', 'md', 'paste'] as const) {
    const doc = parseMarkdown(source, mode)!;
    doc.check();
    const group = doc.child(0);
    assert.equal(group.type, schema.nodes.mdx_component);
    assert.equal(group.attrs.name, 'Tabs');
    assert.equal(group.attrs.open, source.split('\n')[0]);
    assert.equal(group.attrs.close, '</Tabs>');
    assert.equal(group.attrs.indented, true);
    assert.equal(group.childCount, 2);
    const [command, text] = [group.child(0).child(0), group.child(1).child(0)];
    assert.equal(command.type, schema.nodes.code_block);
    assert.equal(command.attrs.info, 'bash');
    assert.equal(command.textContent, 'npm i');
    assert.equal(text.type, schema.nodes.paragraph);
    assert.equal(text.child(1).marks[0]?.type, schema.marks.strong);
    const { text: prose, runs } = project(doc);
    assert.equal(prose, 'Install Yarn');
    const state = EditorState.create({ doc });
    const edited = state.tr.insertText('First, ', runs[0]!.pos).doc;
    assert.equal(edited.child(0).child(0), group.child(0));
    assert.equal(edited.child(0).child(1).textContent, 'First, Install Yarn');
  }
});

test('adjacent tab tags are individual components even without a blank line', () => {
  for (const space of ['', '\n  ', '\n\n  ']) {
    const source = [
      '<Tabs>',
      '<Tab>First</Tab>',
      '<Tab>Second</Tab>',
      '</Tabs>',
    ].join(space);
    const group = parseMarkdown(source, 'mdx')!.child(0);
    assert.equal(group.childCount, 2);
    for (const child of group.children) {
      assert.equal(child.type, schema.nodes.mdx_component);
      assert.equal(child.attrs.name, 'Tab');
      assert.equal(child.attrs.compact, true);
    }
  }
});

test('arbitrary JSX keeps exact tag syntax with fragments, nested props, empty blocks and self-closing elements', () => {
  const open = '<Box.Card active={a => a > 2} icon={<Icon />} {...props}>';
  const doc = parseMarkdown(
    ['<>', open, '<Child />', '<Empty></Empty>', '</Box.Card >', '</>'].join(
      '\n'
    ),
    'mdx'
  )!;
  doc.check();
  const fragment = doc.child(0);
  assert.equal(fragment.attrs.name, '');
  assert.equal(fragment.attrs.open, '<>');
  assert.equal(fragment.attrs.close, '</>');
  const card = fragment.child(0);
  assert.equal(card.attrs.open, open);
  assert.equal(card.attrs.close, '</Box.Card >');
  assert.equal(card.child(0).attrs.open, '<Child />');
  assert.equal(card.child(0).attrs.close, '');
  assert.equal(card.child(0).childCount, 0);
  assert.equal(card.child(1).child(0).type, schema.nodes.paragraph);
  assert.ok(schema.nodeFromJSON(doc.toJSON()).eq(doc));
});

test('inline elements keep outer marks and expose their child prose and marks', () => {
  const snippet = '<Badge id={"a>b"}>Read *carefully*</Badge>';
  const span = parseJsxSpan(snippet)!;
  assert.equal(span.type, schema.nodes.mdx_span);
  assert.equal(span.attrs.open, '<Badge id={"a>b"}>');
  assert.equal(span.textContent, 'Read carefully');
  assert.equal(span.child(1).marks[0]?.type, schema.marks.em);
  const doc = parseMarkdown('Check **' + snippet + '** now.', 'mdx')!;
  const marked = doc.child(0).child(1);
  assert.equal(marked.marks[0]?.type, schema.marks.strong);
  assert.ok(marked.mark([]).eq(span));
  for (const other of [
    snippet + ' extra',
    'before ' + snippet,
    snippet + snippet,
    '<Broken>',
    '{foo}',
    '',
  ])
    assert.equal(parseJsxSpan(other), undefined);
});

test('legacy upgrades leave incomplete source, HTML and non-JSX literals unchanged', () => {
  const raw = (text: string, html = false) =>
    schema.node('mdx_block', { html }, schema.text(text));
  const doc = schema.node('doc', { format: 'mdx' }, [
    raw('<Note>Example</Note>'),
    raw('<Open>'),
    raw('<Note />', true),
    raw('export const version = 1'),
    schema.node('paragraph', null, [
      schema.text('Go '),
      schema.text('<Badge />', [
        schema.mark('strong'),
        schema.mark('mdx_inline'),
      ]),
      schema.text(' {name}', [schema.mark('mdx_inline')]),
    ]),
  ]);
  const next = upgradeJsx(doc);
  next.check();
  assert.equal(next.child(0).type, schema.nodes.mdx_component);
  assert.equal(next.child(0).textContent, 'Example');
  for (const index of [1, 2, 3])
    assert.equal(next.child(index), doc.child(index));
  const span = next.child(4).child(1);
  assert.equal(span.type, schema.nodes.mdx_span);
  assert.deepEqual(span.marks, [schema.mark('strong')]);
  assert.equal(next.child(4).child(2), doc.child(4).child(2));
  assert.equal(upgradeJsx(next), next);
});

test('JSX is inert in clipboard markup, and backups reject non-string opening tags', () => {
  const doc = parseMarkdown('<script onClick={run()}>Danger</script>', 'mdx')!;
  const node = doc.child(0);
  const output = node.type.spec.toDOM!(node);
  assert.deepEqual(output, [
    'div',
    {
      'data-jsx': 'script',
      'data-open': '<script onClick={run()}>',
      'data-close': '</script>',
      'data-compact': '',
      'data-indented': null,
    },
    0,
  ]);
  const forged = {
    ...node.toJSON(),
    attrs: { ...node.attrs, open: ['img', { src: 'private' }] },
  };
  assert.throws(() => schema.nodeFromJSON(forged));
});

test('nested custom JSX is editable in Markdown imports and plain paste', () => {
  for (const source of [
    '> <Catalog.Notice>Restocked</Catalog.Notice>',
    '- <Catalog.Notice>Restocked</Catalog.Notice>',
    'Now **<Catalog.Notice>Restocked</Catalog.Notice>** here',
    '<section>\n  <Catalog.Notice>Restocked</Catalog.Notice>\n</section>',
  ]) {
    const expected = parseMarkdown(source, 'mdx')!;
    for (const mode of ['md', 'paste'] as const) {
      const doc = parseMarkdown(source, mode)!;
      doc.check();
      assert.ok(doc.eq(expected), mode + ' should preserve ' + source);
      let found = false;
      doc.descendants((node) => {
        if (node.attrs.name === 'Catalog.Notice') {
          found = true;
          assert.equal(node.textContent, 'Restocked');
        }
      });
      assert.ok(found);
    }
  }
});

test('Markdown code examples and ordinary HTML keep Markdown semantics', () => {
  for (const mode of ['md', 'paste'] as const) {
    const doc = parseMarkdown(
      'Use {name}.\n\n```mdx\n<Tabs items={[]}/>\n```\n\n<div>Hello</div>',
      mode
    )!;
    assert.equal(doc.firstChild?.firstChild?.text, 'Use {name}.');
    assert.equal(doc.lastChild?.type, schema.nodes.mdx_block);
    assert.equal(doc.lastChild?.attrs.html, true);
  }
});

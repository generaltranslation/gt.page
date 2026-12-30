import test from 'node:test';
import assert from 'node:assert/strict';
import { schema } from '../src/editor/schema.ts';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { createPageFields } from '../src/editor/pageDocument.ts';
import { EditorState } from 'prosemirror-state';
import {
  copyMdx,
  makeDocument,
  readFile,
  starterDocs,
} from '../src/library/documents.ts';
import { markdown } from '../src/library/markdown.ts';
import type { Node } from 'prosemirror-model';

const text = schema.text.bind(schema);
const node = schema.node.bind(schema);
const mark = schema.mark.bind(schema);
const p = (...content: Node[]) => node('paragraph', null, content);
function output(...blocks: Node[]) {
  return markdown(
    makeDocument('', node('doc', null, blocks).toJSON()),
    async () => assert.fail('unnecessary image request')
  );
}

test('export keeps Unicode, literal punctuation and nested marks without grader markup', async () => {
  const link = mark('link', { href: 'https://example.org/an article_(1)' });
  const doc = makeDocument(
    'Draft for review',
    node('doc', null, [
      node('title', null, text('A [draft] 🌊')),
      node('heading', { level: 2 }, text('Résumé')),
      p(
        text('Read '),
        text('this ', [link]),
        text('draft', [link, mark('strong')]),
        text(' now ', [mark('em')]),
        text('soon', [mark('strike')]),
        text(' or '),
        text('later', [mark('underline')]),
        node('hard_break'),
        text('1. *Literal* <b>')
      ),
    ]).toJSON()
  );
  assert.equal(
    await markdown(doc, async () => ''),
    '# A \\[draft\\] 🌊\n\n## Résumé\n\nRead [this **draft**](https://example.org/an%20article_%281%29) *now* ~~soon~~ or <u>later</u>  \n1\\. \\*Literal\\* \\<b\\>\n'
  );
});

test('point sizes export as inline HTML and preserve emphasis', async () => {
  const size = mark('font_size', { pt: 14.5 });
  const line = p(text('Here ', [size]), text('now', [mark('strong'), size]));
  assert.equal(
    await output(line),
    '<span style="font-size: 14.5pt">Here </span>**<span style="font-size: 14.5pt">now</span>**\n'
  );
});

test('file names stay out of markdown and Title can follow other text', async () => {
  const doc = makeDocument(
    'Feedback',
    node('doc', null, p(text('Hello.'))).toJSON()
  );
  assert.equal(await markdown(doc, async () => ''), 'Hello.\n');
  assert.equal(
    await output(
      p(text('Hello.')),
      node('title', null, text('Next', [mark('em')]))
    ),
    'Hello.\n\n# *Next*\n'
  );
});

test('ordered and nested lists, block quotes and dividers keep their structure', async () => {
  const bullet = node(
    'bullet_list',
    null,
    node('list_item', null, p(text('nested')))
  );
  const list = node('ordered_list', { order: 9 }, [
    node('list_item', null, p(text('first'))),
    node('list_item', null, [p(text('next')), bullet]),
  ]);
  assert.equal(
    await output(
      list,
      node('horizontal_rule'),
      node('blockquote', null, [p(text('a')), p(text('b'))])
    ),
    '9. first\n10. next\n\n    - nested\n\n---\n\n> a\n>\n> b\n'
  );
});

test('code spans and fenced blocks handle embedded backticks', async () => {
  const inline = p(text('a`b', [mark('code')]));
  const block = node('code_block', null, text('```\n**raw**'));
  assert.equal(
    await output(inline, block),
    '``a`b``\n\n````\n```\n**raw**\n````\n'
  );
});

test('images use portable reference definitions and unsupported URL schemes are dropped', async () => {
  const [, starter] = starterDocs();
  assert.ok(starter);
  const sample = await markdown(
    starter,
    async () => 'data:image/svg+xml;base64,PHN2Zy8+'
  );
  assert.match(
    sample,
    /^# The shape of language\n\n!\[Layers of blue mountains over a glacial lake\]\[image-1\]/
  );
  assert.ok(sample.endsWith('[image-1]: data:image/svg+xml;base64,PHN2Zy8+\n'));
  const image = node('image', {
    alt: 'sky',
    src: 'data:image/png;base64,ABCD',
  });
  const unsafe = p(
    text('plain', [mark('link', { href: 'javascript:alert(1)' })])
  );
  assert.equal(
    await output(image, unsafe, image),
    '![sky][image-1]\n\nplain\n\n![sky][image-1]\n\n[image-1]: data:image/png;base64,ABCD\n'
  );
});

test('GitHub Markdown opens as editable blocks, retaining repository syntax on export', async () => {
  const input = [
    '# Guide',
    '',
    'Read [**Setup**](./docs/setup.md#start "Guide") or [jump](#end).',
    '',
    '- [x] ~~Install~~',
    '- [ ] Ship',
    '',
    '> [!TIP]',
    '> Keep this handy.',
    '',
    '| Mode | Result |',
    '| --- | --- |',
    '| One | Two |',
    '',
    '![Build](https://example.org/badge.svg) and ![Diagram](./diagram.png)',
    '',
    'Look here[^1].',
    '',
    '[^1]: A footnote.',
    '',
    '## End',
    '',
  ].join('\n');
  for (const name of ['Guide.MD', 'Guide.markdown']) {
    const draft = await readFile(
      new File([input.replaceAll('\n', '\r\n')], name)
    );
    assert.equal(draft.title, 'Guide');
    assert.equal(draft.content.attrs?.format, 'mdx');
    const doc = schema.nodeFromJSON(draft.content);
    doc.check();
    assert.equal(doc.firstChild?.type, schema.nodes.heading);
    assert.equal(
      doc.child(1).child(1).marks[0]?.attrs.href,
      './docs/setup.md#start'
    );
    assert.equal(doc.child(2).type, schema.nodes.bullet_list);
    assert.equal(doc.child(3).type, schema.nodes.blockquote);
    assert.equal(doc.child(4).type, schema.nodes.mdx_block);
    const state = EditorState.create({ doc });
    const edited = {
      ...draft,
      ...createPageFields()(state.tr.insertText('New ', 1).doc),
    };
    assert.equal(edited.content.attrs.format, 'mdx');
    const expect = input.replace('# Guide', '# New Guide');
    for (const format of ['md', 'mdx'] as const) {
      const result = await markdown(
        edited,
        async () => assert.fail('remote image request'),
        format
      );
      assert.equal(result, expect);
    }
  }
});

test('MDX modules, expressions, components and frontmatter survive backup and copy without execution', async (t) => {
  const input = [
    '---',
    'title: Guide',
    '---',
    '',
    'import Note from "./note"',
    '',
    'export const version = 2',
    '',
    '# Getting started',
    '',
    'Use <Badge value={version} /> in version {version}.',
    '',
    '<Note title="Setup">',
    '',
    'Read **carefully**.',
    '',
    '</Note>',
    '',
  ].join('\n');
  const imported = await readFile(new File([input], 'docs.mdx'));
  const restored = await readFile(
    new File([JSON.stringify(imported)], 'backup.json')
  );
  const doc = schema.nodeFromJSON(restored.content);
  assert.equal(doc.attrs.format, 'mdx');
  assert.equal(doc.firstChild?.type, schema.nodes.mdx_block);
  assert.equal(doc.lastChild?.type, schema.nodes.mdx_component);
  assert.equal(doc.lastChild.attrs.open, '<Note title="Setup">');
  assert.equal(doc.lastChild.textContent, 'Read carefully.');
  assert.equal(doc.child(4).child(1).type, schema.nodes.mdx_span);
  assert.equal(doc.child(4).child(1).attrs.open, '<Badge value={version} />');
  assert.equal(doc.child(4).child(3).marks[0]?.type, schema.marks.mdx_inline);
  let copied = '';
  t.mock.getter(globalThis, 'navigator', () => ({
    clipboard: {
      writeText: async (text: string) => {
        copied = text;
      },
    },
  }));
  await copyMdx(restored);
  assert.equal(copied, input);
});

test('MDX export protects ordinary text while keeping code and JSX styles intact', async () => {
  const doc = node('doc', null, [
    p(text('export this {example} <Tag> & '), text('{value}', [mark('code')])),
    p(text('Small', [mark('font_size', { pt: 10 })])),
    node(
      'code_block',
      { info: 'tsx title="example.tsx"' },
      text('const c = <Tag />;')
    ),
  ]);
  const draft = makeDocument('secret filename', doc.toJSON());
  const result = await markdown(draft, async () => '', 'mdx');
  assert.match(result, /\\\{example\\\} \\<Tag\\>/);
  assert.ok(result.includes('<span style={{fontSize: "10pt"}}>Small</span>'));
  assert.ok(result.includes('tsx title="example.tsx"'));
  const parsed = parseMarkdown(result, 'mdx');
  assert.ok(parsed);
  assert.ok(parsed.child(0).eq(doc.child(0)));
  assert.ok(parsed.lastChild?.eq(doc.child(2)));
});

test('pre-MDX backups keep the filename separate and reject unknown document formats', async () => {
  const previous = { ...makeDocument('Guide'), formatVersion: 2 };
  const restored = await readFile(
    new File([JSON.stringify(previous)], 'v2.json')
  );
  assert.equal(restored.title, 'Guide');
  assert.deepEqual(restored.content.content, [{ type: 'paragraph' }]);
  const invalid = {
    ...previous,
    content: { ...previous.content, attrs: { format: 'other' } },
  };
  await assert.rejects(
    readFile(new File([JSON.stringify(invalid)], 'invalid.json'))
  );
});

test('plain prose and URLs do not trigger Markdown paste, but explicit files do', async () => {
  for (const value of [
    'Some notes.\n\nSecond paragraph.',
    'See https://gt.page',
    'name@example.org',
    '#123',
    'people_count',
    '    indented',
  ]) {
    assert.equal(parseMarkdown(value, 'paste'), undefined, value);
  }
  const empty = await readFile(new File([''], 'Notes.md'));
  assert.equal(empty.content.attrs?.format, 'mdx');
  assert.equal(empty.content.content?.[0]?.type, 'paragraph');
  const plain = await readFile(new File(['# Heading'], 'notes.txt'));
  assert.equal(plain.content.content?.[0]?.content?.[0]?.text, '# Heading');
  assert.equal(plain.content.attrs?.format, undefined);
});

test('unsafe Markdown URLs are dropped, and repeated marks form valid editor content', async () => {
  const body = parseMarkdown(
    '*A *second* style* and [plain](javascript:alert) ![bad](data:text/html,hi)',
    'md'
  );
  assert.ok(body);
  body.check();
  assert.equal(
    await output(...body.children),
    '*A second style* and plain bad\n'
  );
});

test('README badges and comments stay source in Markdown and use JSX syntax in MDX', async () => {
  const source = [
    '<!-- Project badge -->',
    '',
    '<div align="center">',
    '  <a href="guide.md"><img alt="Guide" src="https://example.org/badge.svg"></a>',
    '</div>',
    '',
    'First<br>Second',
    '',
  ].join('\n');
  const doc = await readFile(new File([source], 'README.md'));
  assert.equal(await markdown(doc, async () => ''), source);
  const result = await markdown(doc, async () => '', 'mdx');
  assert.ok(result.includes('{/* Project badge */}'));
  assert.ok(result.includes('badge.svg" /></a>'));
  assert.ok(result.includes('First<br />Second'));
  const parsed = parseMarkdown(result, 'mdx');
  assert.ok(parsed);
  parsed.check();
});

test('pasted import examples keep braces in ordinary prose literal and fence info survives', async () => {
  const source = [
    '# Config',
    '',
    'Use {name}.',
    '',
    '~~~js title="`index`"',
    'import setup from "./setup"',
    '~~~',
  ].join('\n');
  const doc = parseMarkdown(source, 'paste');
  assert.ok(doc);
  const result = await markdown(
    makeDocument('Config', doc.toJSON()),
    async () => '',
    'mdx'
  );
  assert.equal(result, source.replace('{name}', '\\{name\\}') + '\n');
  assert.ok(parseMarkdown(result, 'mdx')?.eq(doc));
});

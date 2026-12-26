import test from 'node:test';
import assert from 'node:assert/strict';
import { schema } from '../src/editor/schema.ts';
import { makeDocument, starterDocs } from '../src/library/documents.ts';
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

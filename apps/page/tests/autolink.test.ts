import assert from 'node:assert/strict';
import test from 'node:test';
import { baseKeymap } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { splitListItem } from 'prosemirror-schema-list';
import {
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { autoLink, autoLinkHref } from '../src/editor/autolink.ts';
import { keepFontSizeOnEnter } from '../src/editor/fontSize.ts';
import { externalChange } from '../src/editor/linked.ts';
import { schema } from '../src/editor/schema.ts';

function editor(block = schema.node('paragraph')) {
  const doc = schema.node('doc', null, block);
  const view = {
    state: EditorState.create({
      doc,
      selection: TextSelection.atEnd(doc),
      plugins: [history(), autoLink()],
    }),
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
      view.state.doc.check();
    },
  };
  return view;
}

test('whole web and email addresses get a destination without changing their spelling', () => {
  for (const [address, href] of [
    ['example.org', 'https://example.org'],
    [
      'www.example.org/read.md?x=y#part',
      'https://www.example.org/read.md?x=y#part',
    ],
    ['http://localhost:9463', 'http://localhost:9463'],
    ['HTTPS://Example.org/A%20B', 'HTTPS://Example.org/A%20B'],
    ['me+notes@example.org', 'mailto:me+notes@example.org'],
    ['mailto:name@example.org', 'mailto:name@example.org'],
  ] as const)
    assert.equal(autoLinkHref(address), href);
  for (const text of [
    'See example.org',
    'example.org\nexample.com',
    'example.org hello',
    'https://',
    'https://example.org:99999',
    'ftp://example.org',
    '//example.org',
    'javascript:alert(1)',
    'javascript:foo@example.org',
    'https://me@example.org',
    'a@b',
    'e.g.',
    '1.23',
    'README.md',
    'guide.mdx#intro',
  ])
    assert.equal(autoLinkHref(text), undefined, text);
});

test('space links only a finished address, preserving punctuation, formatting, and the next word', () => {
  const strong = schema.mark('strong');
  const address = 'https://example.org/wiki/Name_(film)';
  const initial = schema.node('paragraph', null, [
    schema.text('See 🌊 ('),
    schema.text(address.slice(0, 11), [strong]),
  ]);
  const view = editor(initial);
  view.dispatch(
    view.state.tr.setStoredMarks([]).insertText(address.slice(11) + ').')
  );
  const before = view.state.doc;
  assert.equal(
    before.rangeHasMark(0, before.content.size, schema.marks.link),
    false
  );
  view.dispatch(view.state.tr.insertText(' '));
  view.dispatch(view.state.tr.insertText('next'));
  const link = schema.mark('link', { href: address });
  const expected = schema.node('paragraph', null, [
    schema.text('See 🌊 ('),
    schema.text(address.slice(0, 11), [link, strong]),
    schema.text(address.slice(11), [link]),
    schema.text('). next'),
  ]);
  assert.ok(view.state.doc.child(0).eq(expected));
  assert.ok(view.state.selection.eq(TextSelection.atEnd(view.state.doc)));
});

test('the first Undo removes only automatic formatting, and Redo restores it', () => {
  const view = editor();
  view.dispatch(view.state.tr.insertText('gt.page'));
  view.dispatch(view.state.tr.insertText(' '));
  const linked = view.state.doc;
  assert.ok(
    linked
      .child(0)
      .child(0)
      .eq(
        schema.text('gt.page', [
          schema.mark('link', { href: 'https://gt.page' }),
        ])
      )
  );
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(
    view.state.doc
      .child(0)
      .eq(schema.node('paragraph', null, schema.text('gt.page ')))
  );
  assert.ok(redo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(linked));
});

test('Enter links an email in a paragraph or list and keeps the font size on the new line', () => {
  const size = schema.mark('font_size', { pt: 20 });
  const email = 'contact@example.org';
  const paragraph = schema.node('paragraph', null, schema.text(email, [size]));
  const list = schema.node(
    'bullet_list',
    null,
    schema.node('list_item', null, paragraph)
  );
  for (const block of [paragraph, list]) {
    const view = editor(block);
    const enter = keepFontSizeOnEnter(
      block === list ? splitListItem(schema.nodes.list_item) : baseKeymap.Enter!
    );
    assert.ok(enter(view.state, view.dispatch));
    view.dispatch(view.state.tr.insertText('Next'));
    const first =
      block === list
        ? view.state.doc.child(0).child(0).child(0)
        : view.state.doc.child(0);
    const link = schema.mark('link', { href: 'mailto:' + email });
    assert.ok(first.child(0).eq(schema.text(email, [link, size])));
    assert.ok(
      view.state.selection.$from.nodeBefore?.eq(schema.text('Next', [size]))
    );
  }
});

test('code, existing links, plain pastes, and incoming document changes stay untouched', () => {
  const address = 'example.org';
  for (const mark of [
    schema.mark('link', { href: 'https://elsewhere.com' }),
    schema.mark('code'),
    schema.mark('mdx_inline'),
  ]) {
    const first = schema.text('example', [mark]);
    const view = editor(
      schema.node('paragraph', null, [first, schema.text('.org')])
    );
    view.dispatch(view.state.tr.insertText(' '));
    assert.ok(view.state.doc.child(0).child(0).eq(first));
    assert.ok(view.state.doc.child(0).child(1).eq(schema.text('.org ')));
  }
  const code = editor(schema.node('code_block', null, schema.text(address)));
  code.dispatch(code.state.tr.insertText(' '));
  assert.ok(
    code.state.doc
      .child(0)
      .child(0)
      .eq(schema.text(address + ' '))
  );
  for (const key of ['paste', 'composition', externalChange]) {
    const view = editor();
    view.dispatch(view.state.tr.insertText(address + ' ').setMeta(key, true));
    assert.ok(
      view.state.doc
        .child(0)
        .child(0)
        .eq(schema.text(address + ' '))
    );
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import {
  AllSelection,
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { pasteMarkdown } from '../src/editor/clipboard.ts';
import { schema } from '../src/editor/schema.ts';

function editor(doc: Node, selection = TextSelection.atEnd(doc)) {
  const view = {
    state: EditorState.create({ doc, selection, plugins: [history()] }),
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
    },
    isDestroyed: false,
    pasteHTML: () => assert.fail('unexpected HTML paste'),
    pasteText: () => assert.fail('unexpected text paste'),
  };
  return view;
}

function clipboard(text: string, html = '') {
  const formats: Record<string, string> = {
    'text/plain': text,
    'text/html': html,
  };
  return { getData: (type: string) => formats[type] ?? '' };
}

function paragraphDoc(...content: Node[]) {
  return schema.node('doc', null, schema.node('paragraph', null, content));
}

function deferLink(view: ReturnType<typeof editor>, address: string) {
  const before = view.state;
  let fallback: (() => void) | undefined;
  function open(url: string, paste: () => void) {
    assert.equal(url, address);
    fallback = paste;
    return true;
  }
  assert.ok(pasteMarkdown(view, clipboard(address), false, false, open));
  assert.equal(view.state, before);
  assert.ok(fallback);
  return fallback;
}

test('a missed Markdown lookup pastes an undoable link at the original caret', () => {
  const doc = paragraphDoc(schema.text('Read '));
  const view = editor(doc);
  const url = 'https://example.org:8443/docs?lang=en#usage';
  const paste = deferLink(view, url);
  view.dispatch(view.state.tr.setMeta('decorations', true));
  paste();
  const link = schema.mark('link', { href: url });
  assert.ok(
    view.state.doc
      .child(0)
      .child(1)
      .eq(schema.text(url, [link]))
  );
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
});

test('a late fallback ignores edits, selection changes and destroyed editors', () => {
  const doc = paragraphDoc(schema.text('Read '));
  for (const change of ['edit', 'move', 'destroy']) {
    const view = editor(doc, TextSelection.create(doc, 1));
    const paste = deferLink(view, 'https://example.org');
    if (change === 'edit') view.dispatch(view.state.tr.insertText('!', 6));
    if (change === 'move')
      view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, 3)));
    if (change === 'destroy') view.isDestroyed = true;
    const before = view.state;
    paste();
    assert.equal(view.state, before, change);
  }
});

test('pasting a web address inserts a formatted link and leaves the caret outside it', () => {
  const strong = schema.mark('strong');
  const view = editor(schema.node('doc', null, schema.node('title')));
  view.dispatch(view.state.tr.addStoredMark(strong));
  view.dispatch(view.state.tr.insertText('Read '));
  const before = view.state;
  const address = 'example.org/docs?q=abc#usage';
  assert.ok(pasteMarkdown(view, clipboard(address), false));
  const { doc, selection } = view.state;
  assert.equal(doc.attrs.format, 'page');
  assert.equal(doc.child(0).type, schema.nodes.title);
  assert.equal(doc.textContent, 'Read ' + address);
  const link = schema.mark('link', { href: 'https://' + address });
  assert.ok(
    doc
      .child(0)
      .child(1)
      .eq(schema.text(address, [strong, link]))
  );
  assert.ok(selection.eq(TextSelection.atEnd(doc)));
  assert.equal(schema.marks.link.isInSet(selection.$from.marks()), undefined);
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(before.doc));
  assert.ok(redo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
});

test('pasting a file URL over text keeps the label and marks instead of opening the file', () => {
  const strong = schema.mark('strong');
  const old = schema.mark('link', { href: 'https://example.org/old' });
  const doc = paragraphDoc(
    schema.text('See '),
    schema.text('our ', [old]),
    schema.text('guide', [strong]),
    schema.text('.')
  );
  const selection = TextSelection.create(doc, 14, 5);
  const view = editor(doc, selection);
  const href = 'https://github.com/owner/repo/blob/main/README.md';
  const data = clipboard(href, '<a href="' + href + '">README</a>');
  const never = () => assert.fail('unexpected file open');
  assert.ok(pasteMarkdown(view, data, false, false, never));
  const link = schema.mark('link', { href });
  const expected = paragraphDoc(
    schema.text('See '),
    schema.text('our ', [link]),
    schema.text('guide', [strong, link]),
    schema.text('.')
  );
  assert.ok(view.state.doc.eq(expected));
  assert.ok(view.state.selection.empty);
  assert.equal(view.state.selection.from, selection.to);
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
  assert.ok(view.state.selection.eq(selection));
});

test('a single URI links a selected paragraph, including after Select All', () => {
  const doc = paragraphDoc(schema.text('Write to us'));
  const view = editor(doc, new AllSelection(doc));
  const address = 'mailto:hello@example.org';
  const data = {
    getData: (type: string) =>
      type === 'text/uri-list' ? '# Contact\r\n' + address : '',
  };
  assert.ok(pasteMarkdown(view, data, false));
  assert.equal(view.state.doc.textContent, doc.textContent);
  assert.equal(view.state.doc.child(0).child(0).marks[0]?.attrs.href, address);
});

test('a URL pasted as plain text or across code stays on the normal paste path', () => {
  const data = clipboard('https://example.org');
  for (const mark of ['code', 'mdx_inline']) {
    const doc = paragraphDoc(
      schema.text('See '),
      schema.text('name', [schema.mark(mark)])
    );
    const view = editor(doc, TextSelection.create(doc, 1, 9));
    assert.equal(pasteMarkdown(view, data, false), false);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, 1, 4)));
    assert.equal(pasteMarkdown(view, data, true), false);
    assert.equal(
      pasteMarkdown(view, clipboard('javascript:alert(1)'), false),
      false
    );
    assert.equal(view.state.doc, doc);
  }
});

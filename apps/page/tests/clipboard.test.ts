import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  clipboardAction,
  openCopiedParagraph,
  pasteIntoTitle,
} from '../src/editor/clipboard.ts';
import { schema } from '../src/editor/schema.ts';

function copyAll(doc: Node) {
  const selection = new AllSelection(doc);
  const state = EditorState.create({ doc, selection });
  return openCopiedParagraph(selection.content(), { state });
}

function applyPaste(state: EditorState, slice: Slice) {
  let pasted = state;
  const handled = pasteIntoTitle(
    { state, dispatch: (tr) => (pasted = state.apply(tr)) },
    slice
  );
  return handled ? pasted : state.apply(state.tr.replaceSelection(slice));
}

test('Select All copies a single paragraph inline without adding a space or a break', () => {
  const words = [
    schema.text('Hello, '),
    schema.text('world', [schema.mark('strong')]),
  ];
  const doc = schema.node('doc', null, schema.node('paragraph', null, words));
  const state = EditorState.create({
    doc,
    selection: TextSelection.atEnd(doc),
  });
  const pasted = applyPaste(state, copyAll(doc));
  assert.ok(
    pasted.doc.eq(
      schema.node(
        'doc',
        null,
        schema.node('paragraph', null, [...words, ...words])
      )
    )
  );
  assert.ok(pasted.selection.eq(TextSelection.atEnd(pasted.doc)));
});

test('Select All preserves empty paragraphs, multiple blocks and headings', () => {
  const empty = schema.node('paragraph');
  const text = schema.text('Hello, world');
  const paragraph = schema.node('paragraph', null, text);
  const heading = schema.node('heading', null, text);
  for (const blocks of [
    [empty],
    [paragraph, empty],
    [paragraph, paragraph],
    [heading],
  ]) {
    const doc = schema.node('doc', null, blocks);
    assert.ok(copyAll(doc).eq(new AllSelection(doc).content()));
  }
});

test('pasting a copied paragraph keeps the title style, marks and caret anywhere in the document', () => {
  const body = schema.node('paragraph', null, schema.text('Keep this body.'));
  const doc = schema.node('doc', null, [body, schema.node('paragraph'), body]);
  const before = EditorState.create({
    doc,
    selection: TextSelection.create(doc, body.nodeSize + 1),
    plugins: [history()],
  });
  const state = before.apply(
    before.tr.setBlockType(before.selection.from, undefined, schema.nodes.title)
  );
  const text = schema.text('A walk 🌲', [schema.mark('strong')]);
  const slice = new Slice(
    Fragment.from(schema.node('paragraph', null, text)),
    0,
    0
  );
  const pasted = applyPaste(state, slice);
  assert.ok(
    pasted.doc.eq(
      schema.node('doc', null, [body, schema.node('title', null, text), body])
    )
  );
  assert.equal(pasted.selection.$from.parent.type, schema.nodes.title);
  assert.equal(pasted.selection.$from.parentOffset, text.nodeSize);
  assert.ok(
    undo(pasted, (tr) => {
      const restored = pasted.apply(tr);
      assert.ok(restored.doc.eq(state.doc));
      assert.ok(restored.selection.eq(state.selection));
    })
  );
});

test('pasted lines replace only the selected title text and keep line breaks', () => {
  const doc = schema.node(
    'doc',
    null,
    schema.node('title', null, schema.text('The old trail'))
  );
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, 8, 5),
  });
  const slice = new Slice(
    Fragment.from([
      schema.node('paragraph', null, schema.text('high')),
      schema.node('paragraph', null, schema.text('mountain')),
    ]),
    1,
    1
  );
  const pasted = applyPaste(state, slice);
  assert.ok(
    pasted.doc.eq(
      schema.node(
        'doc',
        null,
        schema.node('title', null, [
          schema.text('The high'),
          schema.node('hard_break'),
          schema.text('mountain trail'),
        ])
      )
    )
  );
  assert.equal(
    pasted.selection.$from.parentOffset,
    'The high\nmountain'.length
  );
});

test('a single pasted line stays a title after selecting a title-only document', () => {
  const doc = schema.node(
    'doc',
    null,
    schema.node('title', null, schema.text('Old title'))
  );
  const state = EditorState.create({ doc, selection: new AllSelection(doc) });
  const text = schema.text('New title');
  const slice = new Slice(
    Fragment.from([
      schema.node('paragraph', null, text),
      schema.node('paragraph'),
    ]),
    1,
    1
  );
  const pasted = applyPaste(state, slice);
  assert.ok(
    pasted.doc.eq(schema.node('doc', null, schema.node('title', null, text)))
  );
  assert.ok(pasted.selection.eq(TextSelection.atEnd(pasted.doc)));
});

test('a formatted paragraph pasted into a blank document stays in the body and undoes in one step', () => {
  const state = EditorState.create({ schema, plugins: [history()] });
  const paragraph = schema.node(
    'paragraph',
    null,
    schema.text('A walk 🌲', [schema.mark('strong')])
  );
  const slice = new Slice(Fragment.from(paragraph), 0, 0);
  const pasted = applyPaste(state, slice);
  assert.ok(pasted.doc.eq(schema.node('doc', null, paragraph)));
  assert.ok(pasted.selection.eq(TextSelection.atEnd(pasted.doc)));
  assert.ok(
    undo(pasted, (tr) => {
      const restored = pasted.apply(tr);
      assert.ok(restored.doc.eq(state.doc));
      assert.ok(restored.selection.eq(state.selection));
    })
  );
});

test('pasting multiple lines replaces only the selected text and preserves breaks', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('The old trail')),
    schema.node('paragraph', null, schema.text('Keep this body.')),
  ]);
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, 8, 5),
  });
  const lines = Fragment.from([
    schema.node('paragraph', null, [
      schema.text('high'),
      schema.node('hard_break'),
      schema.text('mountain'),
    ]),
    schema.node('paragraph', null, schema.text('lake')),
  ]);
  const pasted = applyPaste(state, new Slice(lines, 1, 1));
  assert.equal(pasted.doc.childCount, 3);
  const first = pasted.doc.child(0);
  assert.equal(
    first.textBetween(0, first.content.size, '', '\n'),
    'The high\nmountain'
  );
  assert.equal(pasted.doc.child(1).textContent, 'lake trail');
  assert.equal(pasted.selection.$from.parentOffset, 'lake'.length);
  assert.ok(pasted.doc.child(2).eq(doc.child(1)));
});

test('pasting after Select All preserves the supplied blocks in titled and untitled documents', () => {
  const previous = schema.node('paragraph', null, schema.text('Old text'));
  const title = schema.node('title', null, schema.text('Old title'));
  const text = schema.text('New text', [schema.mark('em')]);
  const paragraph = schema.node('paragraph', null, text);
  const list = schema.node(
    'bullet_list',
    null,
    schema.node('list_item', null, paragraph)
  );
  const lines = [paragraph, schema.node('paragraph')];
  const copied = schema.node('doc', null, [title, list]);
  for (const blocks of [[previous], [title, previous]]) {
    const doc = schema.node('doc', null, blocks);
    const state = EditorState.create({ doc, selection: new AllSelection(doc) });
    for (const [slice, expected] of [
      [new Slice(Fragment.from(text), 0, 0), [paragraph]],
      [new Slice(Fragment.from(paragraph), 1, 1), [paragraph]],
      [new Slice(Fragment.from(lines), 1, 1), lines],
      [new Slice(Fragment.from(list), 0, 0), [list]],
      [new AllSelection(copied).content(), copied.children],
    ] as const) {
      const pasted = applyPaste(state, slice);
      assert.ok(pasted.doc.eq(schema.node('doc', null, expected)));
    }
  }
});

function editor() {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('A walk')),
  ]);
  const pasted: string[] = [];
  function paste(text: string) {
    pasted.push(text);
    return true;
  }
  const view = {
    state: EditorState.create({ doc }),
    hasFocus: () => true,
    pasteHTML: (html: string) => paste('HTML: ' + html),
    pasteText: (text: string) => paste('Text: ' + text),
  } as EditorView;
  return { view, pasted };
}

test('paste prefers HTML and paste without formatting requests text', async (t) => {
  const { view, pasted } = editor();
  const item = {
    types: ['text/plain', 'text/html'],
    getType: async (type: string) =>
      new Blob([type === 'text/html' ? '<b>Hill</b>' : 'Hill']),
  };
  const clipboard = {
    read: async () => [item],
    readText: async () => 'Hill',
  };
  t.mock.getter(globalThis, 'navigator', () => ({ clipboard }));
  assert.ok(await clipboardAction(view, 'paste'));
  assert.ok(await clipboardAction(view, 'pastePlain'));
  item.types = ['text/plain'];
  assert.ok(await clipboardAction(view, 'paste'));
  assert.deepEqual(pasted, ['HTML: <b>Hill</b>', 'Text: Hill', 'Text: Hill']);
});

test('paste cancels when access is denied or the target changes while waiting', async (t) => {
  const { view, pasted } = editor();
  const clipboard = { readText: async () => 'Hill' };
  t.mock.getter(globalThis, 'navigator', () => ({ clipboard }));
  const pending = clipboardAction(view, 'pastePlain');
  const { doc, tr } = view.state;
  view.state = view.state.apply(tr.setSelection(TextSelection.create(doc, 3)));
  assert.equal(await pending, false);

  const stale = clipboardAction(view, 'pastePlain');
  view.state = view.state.apply(view.state.tr.insertText('!', 7));
  assert.equal(await stale, false);

  clipboard.readText = async () => {
    throw new Error('Permission denied');
  };
  assert.equal(await clipboardAction(view, 'pastePlain'), false);
  assert.deepEqual(pasted, []);
});

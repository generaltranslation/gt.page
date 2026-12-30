import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo } from 'prosemirror-history';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import {
  AllSelection,
  EditorState,
  NodeSelection,
  TextSelection,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  clipboardAction,
  openCopiedParagraph,
  loadMarkdown,
  pasteMarkdown,
  pasteSlice,
} from '../src/editor/clipboard.ts';
import { schema } from '../src/editor/schema.ts';

// Exercise the synchronous path after the first Markdown paste.
await loadMarkdown();

function copyAll(doc: Node) {
  const selection = new AllSelection(doc);
  const state = EditorState.create({ doc, selection });
  return openCopiedParagraph(selection.content(), { state });
}

function applyPaste(state: EditorState, slice: Slice) {
  let pasted = state;
  const handled = pasteSlice(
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

test('repeated image pastes add a new copy each time and undo separately', () => {
  const body = schema.node('paragraph', null, schema.text('Hello, world'));
  const doc = schema.node('doc', null, [body, schema.node('paragraph')]);
  const state = EditorState.create({
    doc,
    selection: TextSelection.atEnd(doc),
    plugins: [history()],
  });
  const image = schema.node('image', { src: '/landscape.svg' });
  const slice = new Slice(Fragment.from(image), 0, 0);
  const first = applyPaste(state, slice);
  const second = applyPaste(first, slice);
  const third = applyPaste(second, slice);
  assert.ok(
    third.doc.eq(schema.node('doc', null, [body, image, image, image]))
  );
  assert.ok(
    third.selection.eq(NodeSelection.create(third.doc, second.doc.content.size))
  );
  let current = third;
  for (const previous of [second, first, state]) {
    assert.ok(undo(current, (tr) => (current = current.apply(tr))));
    assert.ok(current.doc.eq(previous.doc));
    assert.ok(current.selection.eq(previous.selection));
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

function editor(
  doc = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('A walk')),
  ])
) {
  const pasted: string[] = [];
  function paste(text: string) {
    pasted.push(text);
    return true;
  }
  const view = {
    state: EditorState.create({ doc, plugins: [history()] }),
    dispatch: (tr) => {
      view.state = view.state.apply(tr);
    },
    hasFocus: () => true,
    pasteHTML: (html: string) => paste('HTML: ' + html),
    pasteText: (text: string) => paste('Text: ' + text),
  } as EditorView;
  return { view, pasted };
}

function clipboardData(formats: Record<string, string | undefined>) {
  return { getData: (type: string) => formats[type] ?? '' };
}

const fileUrl = 'https://github.com/owner/repo/blob/main/My%20guide.md#usage';

test('a single pasted file URL can open without changing the document or selection', () => {
  const { view, pasted } = editor();
  view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
  const before = view.state;
  const opened: string[] = [];
  function open(url: string) {
    opened.push(url);
    return true;
  }
  const raw = 'raw.githubusercontent.com/owner/repo/main/file.mdx';
  for (const formats of [
    {
      'text/plain': '  ' + fileUrl + '\n',
      'text/html': '<a href="' + fileUrl + '">Link</a>',
    },
    { 'text/plain': raw },
    { 'text/uri-list': '# Link\r\n' + fileUrl + '\r\n' },
  ]) {
    assert.ok(pasteMarkdown(view, clipboardData(formats), false, false, open));
  }
  assert.deepEqual(opened, [fileUrl, raw, fileUrl]);
  assert.equal(view.state, before);
  assert.deepEqual(pasted, []);
});

test('the URL opener skips embedded links, multiple URLs, code, plain paste, linked docs and internal copies', () => {
  const { view } = editor();
  const never = () => assert.fail('unexpected URL open');
  const data = clipboardData({ 'text/plain': fileUrl });
  assert.equal(pasteMarkdown(view, data, true, false, never), false);
  assert.ok(pasteMarkdown(view, data, false, true, never));
  assert.equal(view.state.doc.child(0).child(0).marks[0]?.attrs.href, fileUrl);
  for (const formats of [
    { 'text/plain': 'Read ' + fileUrl },
    { 'text/uri-list': fileUrl + '\r\n' + fileUrl },
    {
      'text/plain': fileUrl,
      'text/html': '<p data-pm-slice="1 1 []">Link</p>',
    },
  ]) {
    assert.equal(
      pasteMarkdown(view, clipboardData(formats), false, false, never),
      false
    );
  }
  const code = editor(schema.node('doc', null, schema.node('code_block')));
  assert.equal(pasteMarkdown(code.view, data, false, false, never), false);
  view.dispatch(view.state.tr.addStoredMark(schema.mark('code')));
  assert.equal(pasteMarkdown(view, data, false, false, never), false);
});

test('menu URL paste respects plain text and falls back to the original rich link when declined', async (t) => {
  const { view, pasted } = editor();
  const open = t.mock.fn((url: string) => url === fileUrl);
  const formats: Record<string, string> = { 'text/uri-list': fileUrl };
  const clipboard = {
    readText: async () => fileUrl,
    read: async () => [
      {
        types: Object.keys(formats),
        getType: async (type: string) => new Blob([formats[type]!]),
      },
    ],
  };
  t.mock.getter(globalThis, 'navigator', () => ({ clipboard }));
  assert.ok(await clipboardAction(view, 'paste', false, open));
  assert.ok(await clipboardAction(view, 'pastePlain', false, open));
  assert.equal(open.mock.callCount(), 1);
  formats['text/plain'] = 'https://example.com/page';
  formats['text/html'] = '<a href="https://example.com/page">Page</a>';
  assert.ok(await clipboardAction(view, 'paste', false, open));
  assert.equal(open.mock.callCount(), 2);
  assert.deepEqual(pasted, [
    'Text: ' + fileUrl,
    'HTML: ' + formats['text/html'],
  ]);
});

test('a delayed URL fallback keeps the original HTML or text after clipboard access ends', () => {
  const { view, pasted } = editor();
  const html = '<a href="https://example.org/guide">Guide</a>';
  const text = '  https:/example.org/guide\n';
  for (const formats of [
    { 'text/plain': 'https://example.org/guide', 'text/html': html },
    { 'text/plain': text, 'text/html': '' },
  ]) {
    let fallback: (() => void) | undefined;
    function open(url: string, paste: () => void) {
      assert.equal(url, formats['text/plain'].trim());
      fallback = paste;
      return true;
    }
    assert.ok(pasteMarkdown(view, clipboardData(formats), false, false, open));
    assert.ok(fallback);
    formats['text/plain'] = '';
    formats['text/html'] = '';
    fallback();
  }
  assert.deepEqual(pasted, ['HTML: ' + html, 'Text: ' + text]);
});

test('Markdown blocks keep their structure and undo together with the MDX format', () => {
  const { view } = editor();
  view.dispatch(view.state.tr.insertText('Before'));
  const before = view.state;
  const data = clipboardData({
    'text/plain': '## Steps\n\n- First\n- Second',
    'text/html': '<div style="white-space: pre"><span>## Steps</span></div>',
  });
  assert.ok(pasteMarkdown(view, data, false));
  const { doc } = view.state;
  assert.equal(doc.attrs.format, 'mdx');
  assert.deepEqual(
    doc.children.map((n) => n.type.name),
    ['paragraph', 'heading', 'bullet_list', 'paragraph']
  );
  assert.equal(doc.child(0).textContent, 'Before');
  assert.equal(doc.child(1).attrs.level, 2);
  assert.equal(doc.child(2).childCount, 2);
  assert.equal(doc.child(3).textContent, 'A walk');
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(before.doc));
  assert.ok(view.state.selection.eq(before.selection));
  assert.ok(redo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
});

test('a Markdown paragraph replaces selected text and preserves an existing title', () => {
  const data = clipboardData({ 'text/plain': '**hike**' });
  const { view } = editor();
  view.dispatch(
    view.state.tr.setSelection(TextSelection.create(view.state.doc, 3, 7))
  );
  assert.ok(pasteMarkdown(view, data, false));
  assert.equal(view.state.doc.childCount, 1);
  assert.equal(view.state.doc.textContent, 'A hike');
  assert.equal(
    view.state.doc.child(0).child(1).marks[0]?.type,
    schema.marks.strong
  );

  const doc = schema.node(
    'doc',
    null,
    schema.node('title', null, schema.text('Old title'))
  );
  view.state = EditorState.create({ doc, selection: new AllSelection(doc) });
  assert.ok(pasteMarkdown(view, data, false));
  assert.equal(view.state.doc.child(0).type, schema.nodes.title);
  assert.equal(view.state.doc.textContent, 'hike');
  assert.equal(view.state.doc.attrs.format, 'mdx');
});

test('ordinary text, rich HTML, internal copies, plain paste, linked docs and code stay on the existing paste path', () => {
  const { view } = editor();
  const before = view.state;
  const text = { 'text/plain': '# Notes' };
  for (const formats of [
    { 'text/plain': 'Some notes' },
    {
      ...text,
      'text/html': '<strong style="white-space:pre-wrap"># Notes</strong>',
    },
    { ...text, 'text/html': '<pre data-pm-slice="0 0 []"># Notes</pre>' },
  ])
    assert.equal(pasteMarkdown(view, clipboardData(formats), false), false);
  const data = clipboardData(text);
  assert.equal(pasteMarkdown(view, data, true), false);
  assert.equal(pasteMarkdown(view, data, false, true), false);
  assert.equal(view.state, before);
  const code = editor(schema.node('doc', null, schema.node('code_block')));
  assert.equal(pasteMarkdown(code.view, data, false), false);
});

test('explicit Markdown and MDX formats take priority over alternative representations', () => {
  for (const type of ['text/markdown', 'text/mdx']) {
    const { view } = editor(schema.node('doc', null, schema.node('paragraph')));
    const data = clipboardData({
      [type]: 'Author',
      'text/plain': 'Other',
      'text/html': '<b>Other</b>',
    });
    assert.ok(pasteMarkdown(view, data, false));
    assert.equal(view.state.doc.attrs.format, 'mdx');
    assert.equal(view.state.doc.textContent, 'Author');
  }
});

test('malformed MDX with no other representation falls back to literal text', () => {
  const { view, pasted } = editor();
  const before = view.state;
  const data = clipboardData({ 'text/mdx': '<Broken>{' });
  assert.ok(pasteMarkdown(view, data, false));
  assert.deepEqual(pasted, ['Text: <Broken>{']);
  assert.equal(view.state, before);
});

test('menu paste also recognizes Markdown unless plain or linked', async (t) => {
  const { view, pasted } = editor();
  const clipboard = { readText: async () => '**Read** ' };
  t.mock.getter(globalThis, 'navigator', () => ({ clipboard }));
  assert.ok(await clipboardAction(view, 'pastePlain'));
  assert.ok(await clipboardAction(view, 'paste', true));
  assert.ok(await clipboardAction(view, 'paste'));
  assert.deepEqual(pasted, ['Text: **Read** ', 'Text: **Read** ']);
  assert.equal(view.state.doc.attrs.format, 'mdx');
  assert.equal(view.state.doc.child(0).firstChild?.text, 'Read');
});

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

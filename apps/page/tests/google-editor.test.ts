import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState, TextSelection } from 'prosemirror-state';
import { history, redo, undo } from 'prosemirror-history';
import {
  clearHistory,
  commentHighlights,
  commentQuotes,
  commentSelection,
  commentTargets,
  externalChange,
  externalUpdate,
  incomingHighlights,
  isCommentShortcut,
  undoHistory,
} from '../src/editor/linked.ts';
import { schema } from '../src/editor/schema.ts';

function doc(...lines: string[]) {
  return schema.node(
    'doc',
    null,
    lines.map((line) =>
      schema.node('paragraph', null, line ? schema.text(line) : undefined)
    )
  );
}

test('comment selections keep the exact text and UTF-16 positions across marks and blocks', () => {
  const first = schema.node('paragraph', null, [
    schema.text('🌳 Green'),
    schema.text(' hill', [schema.mark('strong')]),
    schema.node('hard_break'),
    schema.text('Water'),
  ]);
  const page = schema.node('doc', null, [first, doc(' Birds').child(0)]);
  function selected(from: number, to: number) {
    return commentSelection(
      EditorState.create({
        doc: page,
        selection: TextSelection.create(page, from, to),
      })
    );
  }
  const from = 3;
  const to = first.nodeSize + 3;
  const expected = { quote: ' Green hill\nWater\n B', from, to };
  assert.deepEqual(selected(from, to), expected);
  assert.deepEqual(selected(to, from), expected);
  assert.equal(selected(1, 1), undefined);
  assert.equal(selected(3, 4), undefined);

  const state = EditorState.create({
    doc: page,
    plugins: [commentHighlights()],
  });
  const after = state.apply(
    state.tr.setMeta(commentQuotes, [{ id: 'one', quote: expected.quote }])
  );
  assert.deepEqual(
    commentQuotes
      .getState(after)
      ?.marks.find()
      .map((m) => [m.from, m.to]),
    [[from, to]]
  );
});

test('quotes require a single exact match in the entire document and respect native ranges', () => {
  const first = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('Here', [schema.mark('google_comment', { id: 'native' })]),
      schema.node('google_image'),
      schema.text('and there'),
    ]),
    doc('aaaa').child(0),
  ]);
  const second = doc('Here', 'Sunrise');
  const tabs = [
    { id: 'first', content: first.toJSON() },
    { id: 'second', content: second.toJSON() },
  ];
  const targets = commentTargets(tabs, [
    { id: 'native', quote: 'Sunrise', resolved: false },
    { id: 'unique', quote: 'Sunrise', resolved: false },
    { id: 'both', quote: 'Here', resolved: false },
    { id: 'overlap', quote: 'aaa', resolved: false },
    { id: 'case', quote: 'sunrise', resolved: false },
    { id: 'across-object', quote: 'Hereand', resolved: false },
    { id: 'across-tabs', quote: 'aaaa\nHere', resolved: false },
    { id: 'closed', quote: 'there', resolved: true },
  ]);
  assert.deepEqual(
    [...targets],
    [
      ['native', 'first'],
      ['unique', 'second'],
    ]
  );
  const state = EditorState.create({
    doc: first,
    selection: TextSelection.create(first, 1, 10),
    plugins: [commentHighlights()],
  });
  assert.equal(commentSelection(state), undefined);
  const after = state.apply(
    state.tr.setMeta(commentQuotes, [{ id: 'native', quote: 'there' }])
  );
  assert.equal(commentQuotes.getState(after)?.marks.find().length, 0);
});

test('Drive quote highlights move with edits, clear on ambiguity and never enter document history', () => {
  const initial = doc('🌲 Leaves');
  const state = EditorState.create({
    doc: initial,
    plugins: [history(), commentHighlights()],
  });
  const quotes = [{ id: 'one', quote: 'Leaves' }];
  const marked = state.apply(state.tr.setMeta(commentQuotes, quotes));
  function ranges(state: EditorState) {
    return commentQuotes
      .getState(state)
      ?.marks.find()
      .map((m) => [m.from, m.to]);
  }
  assert.deepEqual(ranges(marked), [[4, 10]]);
  assert.equal(marked.doc, initial);
  assert.equal(undo(marked), false);
  const next = doc('🌲 New Leaves');
  const moved = marked.apply(externalUpdate(marked, next)!);
  assert.deepEqual(ranges(moved), [[8, 14]]);
  assert.equal(undo(moved), false);
  assert.deepEqual(ranges(moved.apply(moved.tr.insertText('Leaves '))), []);
  assert.deepEqual(ranges(moved.apply(moved.tr.insertText('x', 10))), []);
  assert.deepEqual(
    ranges(moved.apply(moved.tr.setMeta(commentQuotes, []))),
    []
  );
});

test('only a deliberate Cmd or Ctrl + Alt + M shortcut starts a new comment', () => {
  function shortcut(keys: KeyboardEventInit) {
    return isCommentShortcut({
      ctrlKey: true,
      metaKey: false,
      altKey: true,
      key: 'm',
      getModifierState: () => !!keys.modifierAltGraph,
      ...keys,
    } as unknown as KeyboardEvent);
  }
  assert.ok(shortcut({}));
  assert.ok(
    shortcut({ metaKey: true, ctrlKey: false, key: 'µ', code: 'KeyM' })
  );
  assert.ok(!shortcut({ key: 'o' }));
  assert.ok(!shortcut({ shiftKey: true }));
  assert.ok(!shortcut({ altKey: false }));
  assert.ok(!shortcut({ repeat: true }));
  assert.ok(!shortcut({ isComposing: true }));
  assert.ok(!shortcut({ modifierAltGraph: true }));
});

test('an incoming edit shifts a selection without becoming an undo step or a new draft', () => {
  const first = doc('One', 'Two');
  const state = EditorState.create({
    doc: first,
    selection: TextSelection.create(first, 6, 9),
    plugins: [history()],
  });
  const next = doc('One 🌲', 'Two');
  const tr = externalUpdate(state, next);
  assert.ok(tr);
  assert.equal(tr.getMeta(externalChange), true);
  const after = state.apply(tr);
  assert.ok(after.doc.eq(next));
  assert.equal(after.selection.from, 9);
  assert.equal(after.selection.to, 12);
  assert.equal(undo(after), false);
  assert.equal(externalUpdate(after, next), undefined);
});

test('incoming highlights skip unchanged prose and disappear on typing', () => {
  const recent = incomingHighlights();
  const before = doc('Open', 'Unchanged', 'Now');
  const next = doc('Opening', 'Unchanged', 'Now!');
  const state = EditorState.create({ doc: before, plugins: [recent] });
  const after = state.apply(externalUpdate(state, next, true)!);
  const marks = recent.getState(after)!.find();
  assert.deepEqual(
    marks.map((m) => next.textBetween(m.from, m.to)),
    ['ing', '!']
  );
  assert.equal(
    recent.getState(after.apply(after.tr.insertText('x')))?.find().length,
    0
  );
  assert.equal(
    recent.getState(state.apply(externalUpdate(state, next, false)!))?.find()
      .length,
    0
  );
});

test('repeated prose, empty paragraphs, lists and tables refresh exactly', () => {
  const list = schema.node(
    'bullet_list',
    null,
    schema.node('list_item', null, doc('Bird').child(0))
  );
  const table = schema.node(
    'google_table',
    null,
    schema.node(
      'google_row',
      null,
      schema.node('google_cell', null, doc('🦢').child(0))
    )
  );
  const variants = [
    doc(''),
    doc('🐁🐁'),
    doc('🐁'),
    doc('One', 'One'),
    doc('One', 'One', 'One'),
    doc('One', ''),
    schema.node('doc', null, [list, table]),
    schema.node('doc', null, [table, list]),
  ];
  for (const before of variants)
    for (const next of variants) {
      const state = EditorState.create({
        doc: before,
        plugins: [incomingHighlights()],
      });
      const tr = externalUpdate(state, next, true);
      assert.ok((tr ? state.apply(tr) : state).doc.eq(next));
    }
});

test('edits on both sides of a draft preserve the cursor and the local undo step', () => {
  const base = doc('One', 'Two', 'Three');
  let state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 9),
    plugins: [history()],
  });
  state = state.apply(state.tr.insertText('!'));
  const remote = doc('One plus', 'Two!', 'Three plus');
  state = state.apply(externalUpdate(state, remote, true)!);
  assert.equal(state.selection.from, 15);
  assert.equal(
    undo(state, (tr) => {
      state = state.apply(tr);
    }),
    true
  );
  assert.ok(state.doc.eq(doc('One plus', 'Two', 'Three plus')));
});

test('remote edits around local typing in one paragraph preserve the caret, undo and redo', () => {
  const base = doc('a middle z');
  const recent = incomingHighlights();
  let state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 9),
    plugins: [history(), recent],
  });
  state = state.apply(state.tr.insertText('!'));
  const next = doc('🌱a middle! z🌲');
  state = state.apply(externalUpdate(state, next, true)!);
  assert.ok(state.doc.eq(next));
  assert.equal(state.selection.from, 12);
  assert.deepEqual(
    recent
      .getState(state)!
      .find()
      .map((m) => next.textBetween(m.from, m.to)),
    ['🌱', '🌲']
  );
  assert.ok(
    undo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.doc.eq(doc('🌱a middle z🌲')));
  assert.equal(undo(state), false);
  assert.ok(
    redo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.doc.eq(next));
  assert.equal(state.selection.from, 12);
});

test('remote replacements and formatting preserve a backwards selection and highlight only new text', () => {
  const base = doc('old middle z');
  const recent = incomingHighlights();
  const state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 11, 5),
    plugins: [recent],
  });
  const next = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('newer '),
      schema.text('middle', [schema.mark('strong')]),
      schema.text(' x'),
    ]),
  ]);
  const after = state.apply(externalUpdate(state, next, true)!);
  assert.ok(after.doc.eq(next));
  assert.equal(after.selection.anchor, 13);
  assert.equal(after.selection.head, 7);
  assert.deepEqual(
    recent
      .getState(after)!
      .find()
      .map((m) => next.textBetween(m.from, m.to)),
    ['newer', 'x']
  );
});

test('a simultaneous insert ordered before local text stays in place across undo and redo', () => {
  for (const [mine, theirs, tail] of [
    ['local', 'remote', ''],
    [' local', ' remote', ''],
    [' here', ' there', 'x'],
  ] as const) {
    const base = doc('A!');
    const recent = incomingHighlights();
    let state = EditorState.create({
      doc: base,
      selection: TextSelection.create(base, 2),
      plugins: [history(), recent],
    });
    state = state.apply(state.tr.insertText(mine));
    const next = doc('A' + theirs + mine + '!' + tail);
    state = state.apply(externalUpdate(state, next, true)!);
    assert.ok(state.doc.eq(next));
    assert.equal(state.selection.from, 2 + theirs.length + mine.length);
    assert.deepEqual(
      recent
        .getState(state)!
        .find()
        .map((m) => next.textBetween(m.from, m.to)),
      tail ? [theirs, tail] : [theirs]
    );
    assert.ok(
      undo(state, (tr) => {
        state = state.apply(tr);
      })
    );
    assert.ok(state.doc.eq(doc('A' + theirs + '!' + tail)));
    assert.ok(
      redo(state, (tr) => {
        state = state.apply(tr);
      })
    );
    assert.ok(state.doc.eq(next));
  }
});

test('a Google font size acknowledgement keeps the cursor, typing style and local undo', () => {
  const base = doc('ABC');
  let state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 3),
    plugins: [history()],
  });
  state = state.apply(state.tr.insertText('x'));
  const strong = schema.mark('strong');
  state = state.apply(state.tr.setStoredMarks([strong]));
  const font = schema.mark('font_size', { pt: 11 });
  const saved = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('ABxC', [font])),
  ]);
  state = state.apply(externalUpdate(state, saved)!);
  assert.ok(state.doc.eq(saved));
  assert.equal(state.selection.from, 4);
  assert.deepEqual(state.storedMarks, [strong]);
  assert.ok(
    undo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.equal(state.doc.textContent, 'ABC');
  assert.ok(font.isInSet(state.doc.child(0).child(0).marks));
  assert.equal(undo(state), false);
});

test('splitting and joining runs for Google annotations keeps a backwards selection in a list', () => {
  function list(annotated: boolean) {
    const comment = schema.mark('google_comment', { id: 'one' });
    const text = annotated
      ? [schema.text('a'), schema.text('🌲b', [comment]), schema.text('c')]
      : [schema.text('a🌲bc')];
    const paragraph = schema.node('paragraph', null, text);
    return schema.node(
      'doc',
      null,
      schema.node(
        'bullet_list',
        null,
        schema.node('list_item', null, paragraph)
      )
    );
  }
  const base = list(false);
  let state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 6, 4),
    plugins: [history()],
  });
  for (const next of [list(true), base]) {
    state = state.apply(externalUpdate(state, next)!);
    assert.ok(state.doc.eq(next));
    assert.equal(state.selection.anchor, 6);
    assert.equal(state.selection.head, 4);
    assert.equal(undo(state), false);
  }
});

test('the caret remains at the end of local typing when remote text follows immediately', () => {
  const base = doc('Z');
  let state = EditorState.create({
    doc: base,
    selection: TextSelection.create(base, 1),
    plugins: [history()],
  });
  state = state.apply(state.tr.insertText('Second author l'));
  state = state.apply(
    externalUpdate(state, doc('Second author lFirst author wrZ'), true)!
  );
  assert.equal(state.selection.head, 1 + 'Second author l'.length);
  state = state.apply(state.tr.insertText('ikes '));
  assert.equal(state.doc.textContent, 'Second author likes First author wrZ');
  assert.ok(
    undo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.equal(state.doc.textContent, 'First author wrZ');
});

test('discarding edits clears undo and redo, then new edits can be undone', () => {
  const original = doc('Keep these words');
  let state = EditorState.create({ doc: original, plugins: [undoHistory] });
  state = state.apply(state.tr.insertText('New ', 1));
  assert.ok(undo(state, (tr) => (state = state.apply(tr))));
  assert.ok(redo(state));
  state = state.apply(state.tr.delete(5, 11));
  assert.ok(undo(state));

  state = clearHistory(state);
  assert.ok(!undo(state));
  assert.ok(!redo(state));
  state = state.apply(externalUpdate(state, original)!);
  assert.ok(state.doc.eq(original));
  assert.ok(!undo(state));

  state = state.apply(state.tr.insertText('Later ', 1));
  assert.ok(undo(state, (tr) => (state = state.apply(tr))));
  assert.ok(state.doc.eq(original));
});

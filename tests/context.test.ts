import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import {
  clearFormatting,
  contextSelection,
  selectedLink,
} from '../src/editor/context.ts';
import { schema } from '../src/editor/schema.ts';

const strong = schema.mark('strong');
const link = schema.mark('link', { href: 'https://example.com' });
const doc = schema.node('doc', null, [
  schema.node('title', null, schema.text('Notes')),
  schema.node('paragraph', null, [
    schema.text('🌲 al'),
    schema.text('pine', [strong]),
    schema.node('hard_break'),
    schema.text('blue ', [link]),
    schema.text('lake', [strong, link]),
    schema.text(' trail'),
  ]),
  schema.node('image', { src: '/landscape.svg' }),
  schema.node('horizontal_rule'),
]);
const start = doc.child(0).nodeSize + 1;
const blue = start + '🌲 alpine'.length + 1;
const end = blue + 'blue lake'.length;
const editor = EditorState.create({ doc });
const hit = (pos: number, affinity = 1) => ({ pos, affinity, inside: -1 });

test('right-click preserves the direction of an existing selection only inside it', () => {
  const selection = TextSelection.create(doc, blue, 2);
  const state = EditorState.create({ doc, selection });
  assert.equal(contextSelection(state, hit(start + 4)), selection);
  assert.equal(contextSelection(state, hit(blue, -1)), selection);
  assert.ok(
    contextSelection(state, hit(blue)).eq(TextSelection.create(doc, blue, end))
  );
});

test('words span marks, respect Unicode offsets and stop at spaces or hard breaks', () => {
  const word = TextSelection.create(doc, start + 3, blue - 1);
  for (const point of [hit(start + 3), hit(start + 6), hit(blue - 1, -1)])
    assert.ok(contextSelection(editor, point).eq(word));
  assert.ok(contextSelection(editor, hit(start + 2)).empty);
  assert.ok(contextSelection(editor, hit(end + 6, 0)).empty);
  assert.ok(
    contextSelection(editor, hit(2)).eq(TextSelection.create(doc, 1, 6))
  );
});

test('link actions cover one complete link across marks and exclude mixed text', () => {
  const expected = { href: 'https://example.com', from: blue, to: end };
  assert.deepEqual(
    selectedLink(TextSelection.create(doc, blue + 2, end - 1)),
    expected
  );
  assert.deepEqual(selectedLink(TextSelection.create(doc, end - 2)), expected);
  assert.equal(
    selectedLink(TextSelection.create(doc, blue, end + 1)),
    undefined
  );
  assert.equal(selectedLink(TextSelection.create(doc, end)), undefined);
  assert.ok(
    contextSelection(editor, hit(end, -1)).eq(
      TextSelection.create(doc, blue, end)
    )
  );
});

test('target the clicked image or divider even on its far edge', () => {
  for (const inside of [doc.content.size - 2, doc.content.size - 1]) {
    const selection = contextSelection(editor, { ...hit(inside + 1), inside });
    assert.ok(selection.eq(NodeSelection.create(doc, inside)));
  }
});

test('clearing formatting affects only the selected range and undoes in one step', () => {
  const selection = TextSelection.create(doc, start + 3, blue - 1);
  let state = EditorState.create({ doc, selection, plugins: [history()] });
  assert.ok(
    clearFormatting(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.equal(state.doc.textContent, doc.textContent);
  assert.equal(clearFormatting(state), false);
  assert.ok(state.doc.rangeHasMark(blue, end, strong));
  assert.ok(
    undo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.doc.eq(doc));
});

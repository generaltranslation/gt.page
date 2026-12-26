import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { EditorState, type Transaction } from 'prosemirror-state';
import { createPageFields } from '../src/editor/pageDocument.ts';
import { schema } from '../src/editor/schema.ts';

const page = schema.node('doc', null, [
  schema.node('title', null, schema.text('Draft')),
  schema.node('paragraph', null, schema.text('First')),
  schema.node('blockquote', null, [
    schema.node('paragraph', null, schema.text('Second')),
  ]),
  schema.node('image', { src: '/landscape.svg', alt: 'A lake' }),
]);

test('unchanged blocks share JSON within one editor mount only', () => {
  const fields = createPageFields();
  const before = fields(page);
  const state = EditorState.create({ doc: page });
  const titleEdit = fields(state.tr.insertText('🌲 ', 1).doc);
  assert.ok(!('title' in titleEdit));
  assert.equal(titleEdit.content.content[0]?.content?.[0]?.text, '🌲 Draft');
  assert.notEqual(titleEdit.content.content, before.content.content);
  assert.equal(titleEdit.content.content[1], before.content.content[1]);
  const edit = fields(
    state.tr.insertText('New ', page.child(0).nodeSize + 1).doc
  );
  assert.notEqual(edit.content.content[1], before.content.content[1]);
  assert.equal(edit.content.content[0], before.content.content[0]);
  assert.notEqual(
    createPageFields()(page).content.content[1],
    before.content.content[1]
  );
  assert.deepEqual(before, { content: page.toJSON() });
});

test('serialization matches a full body export after marks, deletion and undo', () => {
  let state = EditorState.create({ doc: page, plugins: [history()] });
  const fields = createPageFields();
  function check() {
    const doc = state.doc;
    const result = fields(doc);
    assert.deepEqual(result, { content: doc.toJSON() });
    assert.ok(schema.nodeFromJSON(result.content).eq(doc));
  }
  function dispatch(tr: Transaction) {
    state = state.apply(tr);
    check();
  }
  check();
  const start = page.child(0).nodeSize;
  dispatch(state.tr.addMark(start + 1, start + 6, schema.mark('strong')));
  dispatch(state.tr.delete(start, start + page.child(1).nodeSize));
  dispatch(state.tr.delete(0, start));
  assert.ok(undo(state, dispatch));
});

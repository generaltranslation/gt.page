import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import { schema } from '../src/editor/schema.ts';
import {
  backToTitle,
  bodyStart,
  createPage,
  enterBody,
  pageFields,
} from '../src/editor/pageDocument.ts';
import { project } from '../src/grading/document.ts';

const body = schema.node('doc', null, [
  schema.node('heading', { level: 2 }, schema.text('Along the ridge')),
  schema.node('paragraph', null, schema.text('The snow is gone.')),
  schema.node('bullet_list', null, [
    schema.node('list_item', null, [
      schema.node('paragraph', null, schema.text('Who still uses the pass?')),
    ]),
  ]),
]);
const fields = { title: 'Field notes', content: body.toJSON() };
const page = createPage(fields);

test('select from the middle of the title through a list in either direction and undo in one step', () => {
  const end = TextSelection.atEnd(page).from;
  for (const [anchor, head] of [
    [2, end],
    [end, 2],
  ] as const) {
    const selection = TextSelection.create(page, anchor, head);
    const slice = selection.content().content;
    assert.equal(
      slice.textBetween(0, slice.size, '\n'),
      'ield notes\nAlong the ridge\nThe snow is gone.\nWho still uses the pass?'
    );
    const state = EditorState.create({
      doc: page,
      selection,
      plugins: [history()],
    });
    const deleted = state.apply(state.tr.deleteSelection());
    deleted.doc.check();
    assert.equal(deleted.doc.textContent, 'F');
    assert.equal(
      undo(deleted, (tr) => {
        const restored = deleted.apply(tr);
        assert.deepEqual(pageFields(restored.doc), fields);
        assert.ok(restored.selection.eq(selection));
      }),
      true
    );
  }
});

test('select all and delete leaves an editable title and body', () => {
  const state = EditorState.create({
    doc: page,
    selection: new AllSelection(page),
  });
  const empty = state.tr.deleteSelection().doc;
  empty.check();
  assert.deepEqual(pageFields(empty), {
    title: '',
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
});

test('Enter and Backspace cross the title boundary without changing text', () => {
  let state = EditorState.create({ doc: page });
  assert.ok(
    enterBody(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.selection.eq(bodyStart(page)));
  assert.equal(state.selection.$from.parent.textContent, 'Along the ridge');
  assert.ok(
    backToTitle(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.equal(state.selection.from, 1 + fields.title.length);
  assert.ok(state.doc.eq(page));
});

test('the title shifts body positions but stays out of grading and stored body content', () => {
  const titled = createPage({ ...fields, title: '🌲 Field notes' });
  const { text, runs } = project(titled);
  assert.equal(text, project(body).text);
  for (const { pos, start } of runs) {
    const line = text.slice(start).split('\n')[0]!;
    assert.equal(titled.textBetween(pos, pos + line.length), line);
  }
  const saved = pageFields(titled);
  assert.deepEqual(saved.content, fields.content);
  assert.ok(createPage(saved).eq(titled));
});

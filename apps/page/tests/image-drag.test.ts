import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState, NodeSelection } from 'prosemirror-state';
import { moveImage } from '../src/editor/imageDrag.ts';
import { schema } from '../src/editor/schema.ts';

const { doc, paragraph, image, blockquote } = schema.nodes;
const src = 'data:image/png;base64,AA==';
const p = (text: string) => paragraph.create(null, schema.text(text));
const picture = () => image.create({ src, alt: 'Hills' });

function start(...content: Parameters<typeof doc.create>[1][]) {
  return EditorState.create({ doc: doc.create(null, content.flat() as never) });
}
const names = (state: EditorState) =>
  state.doc.children.map((node) => node.textContent || node.type.name);

test('a dragged image moves down or up and stays selected', () => {
  const state = start(p('one'), picture(), p('two'), p('three'));
  const down = state.apply(moveImage(state, 5, 11)!);
  assert.deepEqual(names(down), ['one', 'two', 'image', 'three']);
  assert.ok(down.selection instanceof NodeSelection);
  assert.deepEqual(down.selection.node.attrs, picture().attrs);

  const up = state.apply(moveImage(state, 5, 0)!);
  assert.deepEqual(names(up), ['image', 'one', 'two', 'three']);
});

test('dropping an image beside itself changes nothing', () => {
  const state = start(p('one'), picture(), p('two'));
  assert.equal(moveImage(state, 5, 5), undefined);
  assert.equal(moveImage(state, 5, 6), undefined);
  assert.equal(moveImage(state, 0, 6), undefined, 'only images move');
});

test('an image can move into and out of a quote', () => {
  const state = start(picture(), blockquote.create(null, p('quoted')));
  const inside = state.apply(moveImage(state, 0, 2)!);
  assert.deepEqual(names(inside), ['quoted']);
  assert.equal(inside.doc.firstChild!.firstChild!.type, image);
  const outside = inside.apply(moveImage(inside, 1, 0)!);
  assert.ok(outside.doc.eq(state.doc));
});

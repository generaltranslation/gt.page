import assert from 'node:assert/strict';
import test from 'node:test';
import { baseKeymap } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import {
  AllSelection,
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import {
  changeFontSize,
  keepFontSizeOnEnter,
  selectedFontSize,
} from '../src/editor/fontSize.ts';
import { schema } from '../src/editor/schema.ts';

const size = (pt: number) => schema.mark('font_size', { pt });

function editor(state: EditorState) {
  const view = {
    state,
    nodeDOM: () => null,
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
      view.state.doc.check();
    },
  };
  return view;
}

test('setting the size at the caret changes subsequent typing only and keeps other marks', () => {
  const strong = schema.mark('strong');
  const original = schema.text('AB', [strong, size(12)]);
  const doc = schema.node(
    'doc',
    null,
    schema.node('paragraph', null, original)
  );
  const view = editor(
    EditorState.create({ doc, selection: TextSelection.create(doc, 2) })
  );
  assert.equal(selectedFontSize(view), 12);
  assert.ok(changeFontSize(17.5)(view.state, view.dispatch));
  assert.equal(view.state.doc, doc);
  assert.equal(selectedFontSize(view), 17.5);
  view.dispatch(view.state.tr.insertText('new'));
  const p = view.state.doc.child(0);
  assert.ok(p.child(0).eq(original.cut(0, 1)));
  assert.ok(p.child(1).eq(schema.text('new', [strong, size(17.5)])));
  assert.ok(p.child(2).eq(original.cut(1)));
});

test('stepping a mixed selection adjusts each size independently and undoes as one edit', () => {
  const link = schema.mark('link', { href: 'https://example.org' });
  const doc = schema.node(
    'doc',
    null,
    schema.node('paragraph', null, [
      schema.text('a🌲', [size(10)]),
      schema.text('bc', [link, size(14)]),
    ])
  );
  const selection = TextSelection.create(doc, 5, 2);
  const view = editor(
    EditorState.create({ doc, selection, plugins: [history()] })
  );
  assert.equal(selectedFontSize(view), '');
  assert.ok(changeFontSize('increase')(view.state, view.dispatch));
  const after = view.state.doc;
  assert.ok(view.state.selection.eq(selection));
  assert.ok(
    after
      .child(0)
      .eq(
        schema.node('paragraph', null, [
          schema.text('a', [size(10)]),
          schema.text('🌲', [size(11)]),
          schema.text('b', [link, size(15)]),
          schema.text('c', [link, size(14)]),
        ])
      )
  );
  assert.ok(undo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(doc));
  assert.ok(redo(view.state, view.dispatch));
  assert.ok(view.state.doc.eq(after));
  assert.ok(changeFontSize(18)(view.state, view.dispatch));
  assert.equal(selectedFontSize(view), 18);
  assert.ok(
    view.state.doc
      .child(0)
      .child(2)
      .eq(schema.text('b', [link, size(18)]))
  );
});

test('Select All sizes text across blocks and skips code blocks and images', () => {
  const doc = schema.node('doc', null, [
    schema.node('title', null, schema.text('Title')),
    schema.node('image', { src: '/landscape.svg' }),
    schema.node('code_block', null, schema.text('code')),
    schema.node('paragraph', null, schema.text('Body')),
  ]);
  const view = editor(
    EditorState.create({ doc, selection: new AllSelection(doc) })
  );
  assert.ok(changeFontSize(24)(view.state, view.dispatch));
  const after = view.state.doc;
  assert.ok(
    after
      .child(0)
      .child(0)
      .eq(schema.text('Title', [size(24)]))
  );
  assert.ok(after.child(1).eq(doc.child(1)));
  assert.ok(after.child(2).eq(doc.child(2)));
  assert.ok(
    after
      .child(3)
      .child(0)
      .eq(schema.text('Body', [size(24)]))
  );
  assert.ok(schema.nodeFromJSON(after.toJSON()).eq(after));
  const code = editor(
    EditorState.create({ doc: schema.node('doc', null, doc.child(2)) })
  );
  assert.equal(selectedFontSize(code), undefined);
  assert.ok(!changeFontSize(18)(code.state, code.dispatch));
});

test('Enter carries a body size to the next line but leaves a title size behind', () => {
  const enter = keepFontSizeOnEnter(baseKeymap.Enter!);
  for (const type of ['paragraph', 'title'] as const) {
    const doc = schema.node(
      'doc',
      null,
      schema.node(type, null, schema.text('First', [size(22)]))
    );
    const view = editor(
      EditorState.create({ doc, selection: TextSelection.atEnd(doc) })
    );
    assert.ok(enter(view.state, view.dispatch));
    view.dispatch(view.state.tr.insertText('Next'));
    const marks = type === 'paragraph' ? [size(22)] : [];
    assert.ok(
      view.state.doc
        .child(1)
        .eq(schema.node('paragraph', null, schema.text('Next', marks)))
    );
  }
});

test('only valid point sizes can enter through commands, JSON or pasted CSS', () => {
  const view = editor(EditorState.create({ schema }));
  for (const pt of [0, -1, 400.1, NaN, Infinity]) {
    assert.ok(!changeFontSize(pt)(view.state, view.dispatch));
    assert.throws(
      () => schema.markFromJSON({ type: 'font_size', attrs: { pt } }),
      /The font size is out of range\. Use a size from 1 to 400 points\./
    );
  }
  for (const [bound, step] of [
    [1, 'decrease'],
    [400, 'increase'],
  ] as const) {
    changeFontSize(bound)(view.state, view.dispatch);
    changeFontSize(step)(view.state, view.dispatch);
    assert.equal(selectedFontSize(view), bound);
  }
  const spec = schema.marks.font_size.spec;
  const rule = spec.parseDOM?.[0];
  assert.ok(rule && 'style' in rule && rule.getAttrs);
  assert.deepEqual(rule.getAttrs('18.5pt'), { pt: 18.5 });
  assert.deepEqual(rule.getAttrs('24px'), { pt: 18 });
  for (const css of ['-1pt', '0px', '900pt', '1em', '14pt; color:red'])
    assert.equal(rule.getAttrs(css), false);
  assert.deepEqual(spec.toDOM?.(size(18.5), true), [
    'span',
    { style: 'font-size: 18.5pt' },
    0,
  ]);
});

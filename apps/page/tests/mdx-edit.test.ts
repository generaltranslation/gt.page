import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from 'prosemirror-history';
import { EditorState, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { editorErrors } from '../src/editor/errors.ts';
import { parseMarkdown } from '../src/editor/markdown.ts';
import {
  renderLine,
  sourceEdit,
  tabsTemplate,
  targetSource,
} from '../src/editor/mdxEdit.ts';
import { tabs } from '../src/editor/mdxTabs.ts';
import { schema } from '../src/editor/schema.ts';
import { serializeMarkdown } from '../src/editor/serializeMarkdown.ts';

test('inserting JSX and editing its source are independent undo steps', () => {
  const initial = EditorState.create({ schema, plugins: [history()] });
  const state = initial.apply(
    sourceEdit(initial, { state: initial }, tabsTemplate())
  );
  assert.equal(state.selection.$from.index(1), 0);
  assert.equal(
    state.doc.textBetween(state.selection.from, state.selection.to),
    'Write here.'
  );
  const node = state.doc.child(0);
  const target = { node, pos: 0 };
  assert.deepEqual(tabs(node)?.labels, ['Tab 1', 'Tab 2']);
  assert.equal(state.doc.attrs.format, 'mdx');
  const source = targetSource(target).replace('Write here.', '**Important**');
  const edited = state.apply(sourceEdit(state, { state, target }, source));
  assert.equal(
    edited.doc.child(0).child(0).child(0).child(0).marks[0]?.type.name,
    'strong'
  );
  assert.ok(undo(edited, (tr) => assert.ok(tr.doc.eq(state.doc))));
  assert.ok(undo(state, (tr) => assert.ok(tr.doc.eq(initial.doc))));
});

test('a component edit never consumes invalid, extra or stale input', () => {
  const doc = parseMarkdown('<Note>Draft</Note>\n\nKeep this.', 'mdx')!;
  const state = EditorState.create({ doc });
  const target = { node: doc.child(0), pos: 0 };
  const request = { state, target };
  assert.throws(
    () => sourceEdit(state, request, '<Note>\n\n</Other>'),
    /Line 3, column 1/
  );
  assert.throws(() => sourceEdit(state, request, '<Note/>\n\nOops'), {
    message: editorErrors.jsx,
  });
  const changed = state.apply(state.tr.insertText('New ', 2));
  assert.throws(() => sourceEdit(changed, request, '<OK/>'), {
    message: editorErrors.mdxChanged,
  });
  const next = sourceEdit(
    state,
    request,
    '<Card.Icon onClick={() => alert(1)} />'
  ).doc;
  next.check();
  assert.equal(next.child(0).attrs.name, 'Card.Icon');
  assert.equal(next.child(1), doc.child(1));
});

test('editing inline JSX preserves surrounding formatting and text', () => {
  const doc = parseMarkdown('Before **<Badge>pending</Badge>** after', 'mdx')!;
  const state = EditorState.create({ doc });
  const target = { node: doc.child(0).child(1), pos: 8 };
  assert.equal(targetSource(target), '<Badge>pending</Badge>');
  const next = sourceEdit(state, { state, target }, '<Icon name="done" />').doc;
  assert.equal(
    serializeMarkdown(next),
    'Before **<Icon name="done" />** after'
  );
  assert.throws(() => sourceEdit(state, { state, target }, '<Icon/> extra'), {
    message: editorErrors.jsx,
  });
});

test('document mode accepts multiple components and retains untouched page styles', () => {
  const title = schema.node('title', null, schema.text('Doc'));
  const doc = schema.node('doc', null, [title, schema.node('paragraph')]);
  const state = EditorState.create({ doc });
  const source = '# Doc\n\n<Banner />\n\n<Note>Body</Note>';
  const tr = sourceEdit(state, { state }, source, true);
  assert.equal(tr.doc.child(0), title);
  assert.equal(serializeMarkdown(tr.doc), source);
  assert.equal(tr.doc.child(2).attrs.name, 'Note');
});

test('Enter can turn a typed tag or slash command into an editable block', () => {
  for (const [text, name] of [
    ['/tabs', 'Tabs'],
    ['<Box.Title>', 'Box.Title'],
    ['<Box />', 'Box'],
    ['/jsx', null],
  ] as const) {
    const node = schema.node('paragraph', null, schema.text(text));
    const doc = schema.node('doc', null, [node]);
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, text.length + 1),
    });
    let next = state;
    const view = {
      state,
      dispatch: (tr) => {
        next = state.apply(tr);
      },
    } as EditorView;
    assert.equal(renderLine(view, { node, pos: 0 }), !!name);
    if (name) assert.equal(next.doc.firstChild?.attrs.name, name);
    else assert.equal(next, state);
  }
});

test('clearing inline or block source deletes only that component and can be undone', () => {
  for (const source of ['<Badge/>', 'Start <Badge/> end']) {
    const doc = parseMarkdown(source, 'mdx')!;
    const state = EditorState.create({ doc, plugins: [history()] });
    const pos = source.startsWith('Start') ? 7 : 0;
    const next = state.apply(
      sourceEdit(state, { state, target: { node: doc.nodeAt(pos)!, pos } }, '')
    );
    next.doc.check();
    assert.equal(serializeMarkdown(next.doc), pos ? 'Start  end' : '');
    assert.ok(undo(next, (tr) => assert.ok(tr.doc.eq(doc))));
  }
});

test('editing source keeps embedded images and never resolves remote images', () => {
  const image = schema.node('image', { src: '/landscape.svg', alt: 'View' });
  const note = parseMarkdown('<Note>Draft</Note>', 'mdx')!.child(0);
  const node = note.type.create(note.attrs, [image]);
  const state = EditorState.create({ doc: schema.node('doc', null, [node]) });
  const target = { node, pos: 0 };
  const source = targetSource(target).replace('<Note>', '<Note color="blue">');
  const next = sourceEdit(state, { state, target }, source);
  assert.ok(next.doc.child(0).firstChild?.eq(image));
  const remote = sourceEdit(
    state,
    { state, target },
    source.replace('/landscape.svg', 'https://example.com/img.png')
  );
  assert.equal(remote.doc.child(0).firstChild?.type.name, 'paragraph');
});

test('a Markdown file can contain tabs without expression attributes', () => {
  const doc = parseMarkdown(
    '<Tabs><Tab title="One">First</Tab><Tab title="Two">Next</Tab></Tabs>',
    'md'
  )!;
  assert.deepEqual(tabs(doc.child(0))?.labels, ['One', 'Two']);
});

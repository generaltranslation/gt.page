import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import {
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { loadMarkdown, pasteMarkdown } from '../src/editor/clipboard.ts';
import { schema } from '../src/editor/schema.ts';

function paste(formats: Record<string, string>, content = '') {
  const doc = schema.node(
    'doc',
    null,
    schema.node('paragraph', null, content ? schema.text(content) : undefined)
  );
  const pasted: string[] = [];
  const view = {
    state: EditorState.create({ doc }),
    isDestroyed: false,
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
    },
    pasteHTML: (html: string) => !!pasted.push(html),
    pasteText: (text: string) => !!pasted.push(text),
  };
  const handled = pasteMarkdown(
    view,
    { getData: (type) => formats[type] ?? '' },
    false
  );
  // The browser revokes clipboard access after the paste event.
  formats = {};
  return { view, handled, pasted };
}

test('ordinary prose passes through immediately before Markdown has loaded', () => {
  for (const text of [
    'Some notes.\n\nSecond paragraph.',
    'See https://gt.page/example_one#two',
    '#123',
    'people_count',
    '2 < 3 and 4 > 1',
    'a * b',
  ]) {
    const { handled, pasted } = paste({ 'text/plain': text });
    assert.equal(handled, false, text);
    assert.deepEqual(pasted, []);
  }
});

test('first Markdown and JSX pastes use captured data only at the original target', async () => {
  // Start every paste before the dynamic import resolves.
  const tabs = paste({
    'text/plain':
      '<Tabs>\n  <Tab value="a">One</Tab>\n  <Tab value="b">Two</Tab>\n</Tabs>',
  });
  const span = paste({
    'text/mdx': 'Use <Foo a={1}>**this**</Foo>.',
    'text/plain': 'Other',
  });
  const heading = paste({ 'text/plain': '## Heading' });
  const invalid = paste({
    'text/mdx': '<Broken>{',
    'text/html': '<b>Fallback</b>',
  });
  const literal = paste({ 'text/plain': 'an *unclosed marker' });
  for (const { view, handled } of [tabs, span, heading, invalid, literal]) {
    assert.ok(handled);
    assert.equal(view.state.doc.textContent, '');
  }
  heading.view.dispatch(heading.view.state.tr.setMeta('decorations', true));

  const stale = ['edit', 'move', 'destroy'].map((change) => {
    const { view, handled, pasted } = paste(
      { 'text/plain': '<Example />' },
      'Text'
    );
    assert.ok(handled);
    const { doc, tr } = view.state;
    if (change === 'edit') view.dispatch(tr.insertText('!', 5));
    if (change === 'move')
      view.dispatch(tr.setSelection(TextSelection.create(doc, 3)));
    if (change === 'destroy') view.isDestroyed = true;
    return { view, state: view.state, pasted };
  });

  await loadMarkdown();
  await setImmediate();
  const group = tabs.view.state.doc.child(0);
  assert.equal(group.type, schema.nodes.mdx_component);
  assert.equal(group.attrs.name, 'Tabs');
  assert.deepEqual(
    group.children.map((child) => child.textContent),
    ['One', 'Two']
  );
  const inline = span.view.state.doc.child(0).child(1);
  assert.equal(inline.type, schema.nodes.mdx_span);
  assert.equal(inline.attrs.open, '<Foo a={1}>');
  assert.equal(inline.child(0).marks[0]?.type, schema.marks.strong);
  assert.equal(heading.view.state.doc.child(0).type, schema.nodes.heading);
  assert.deepEqual(invalid.pasted, ['<b>Fallback</b>']);
  assert.deepEqual(literal.pasted, ['an *unclosed marker']);
  for (const { view, state, pasted } of stale) {
    assert.equal(view.state, state);
    assert.deepEqual(pasted, []);
  }
});

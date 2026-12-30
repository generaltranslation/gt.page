import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo, redo } from 'prosemirror-history';
import { EditorState, TextSelection } from 'prosemirror-state';
import { parseMarkdown } from '../src/editor/markdown.ts';
import {
  addTab,
  removeTab,
  removeTabTransaction,
  renameTab,
  tabs,
  tabScrollDelta,
} from '../src/editor/mdxTabs.ts';
import { serializeMarkdown } from '../src/editor/serializeMarkdown.ts';

function block(source: string) {
  const doc = parseMarkdown(source, 'mdx')!;
  doc.check();
  assert.equal(doc.childCount, 1);
  return doc.child(0);
}

test('resizing a tab row reveals only the clipped part of the selected label', () => {
  const strip = { left: 24, right: 197 };
  assert.equal(tabScrollDelta(strip, { left: 47, right: 114 }), 0);
  assert.equal(tabScrollDelta(strip, { left: 87, right: 226 }), 29);
  assert.equal(tabScrollDelta(strip, { left: -5, right: 120 }), -29);
  // An ellipsized label can occupy the full width of a narrow row.
  assert.equal(tabScrollDelta(strip, { left: 139, right: 312 }), 115);
  assert.equal(tabScrollDelta(strip, { left: 0, right: 250 }), 0);
});

const quickstart = [
  "<Tabs items={['npm', 'bun']} groupId=\"install\">",
  '  <Tab value="npm" icon={<Icon />}>',
  '    ~~~bash',
  '    npm install generaltranslation',
  '    ~~~',
  '  </Tab>',
  '',
  '  <Tab value="bun">',
  '    ~~~bash',
  '    bun add generaltranslation',
  '    ~~~',
  '  </Tab>',
  '</Tabs>',
].join('\n');

test('visual tab edits update static items and values without rewriting other props or panel content', () => {
  const original = block(quickstart);
  assert.deepEqual(tabs(original), { labels: ['npm', 'bun'], editable: true });
  const renamed = renameTab(original, 0, 'yarn')!;
  assert.equal(
    renamed.child(0).attrs.open,
    '<Tab value="yarn" icon={<Icon />}>'
  );
  assert.equal(renamed.child(0).content, original.child(0).content);
  assert.equal(renamed.child(1), original.child(1));
  assert.equal(renamed.child(0).child(0).attrs.info, 'bash');
  assert.equal(tabs(original)?.labels[0], 'npm');
  const added = addTab(renamed, 'pnpm')!;
  assert.equal(added.child(2).attrs.open, '<Tab value="pnpm">');
  assert.equal(added.child(2).child(0).type.name, 'paragraph');
  assert.equal(added.child(2).textContent, '');
  const removed = removeTab(added, 1)!;
  const restored = block(serializeMarkdown(removed));
  assert.ok(restored.attrs.open.includes('groupId="install"'));
  assert.deepEqual(tabs(restored), {
    labels: ['yarn', 'pnpm'],
    editable: true,
  });
  assert.equal(restored.child(0).textContent, 'npm install generaltranslation');
});

test('display labels remain independent of tab identifiers and JSX cannot be injected through them', () => {
  const original = block(
    '<Tabs><TabItem label="One" value="one">A</TabItem><TabItem title={"Two"}>B</TabItem></Tabs>'
  );
  assert.deepEqual(tabs(original)?.labels, ['One', 'Two']);
  const label = "\"><Injected /> {run()} & '💡'";
  for (const node of [original, block(quickstart)]) {
    const renamed = renameTab(node, 0, label)!;
    const restored = block(serializeMarkdown(renamed));
    assert.equal(tabs(restored)?.labels[0], label);
    assert.equal(restored.childCount, 2);
    assert.equal(restored.child(0).textContent, node.child(0).textContent);
  }
  const renamed = renameTab(original, 0, 'First')!;
  assert.equal(
    renamed.child(0).attrs.open,
    '<TabItem label="First" value="one">'
  );
  assert.equal(
    addTab(renamed, 'Three')?.child(2).attrs.open,
    '<TabItem label="Three" value="Three">'
  );
});

test('computed labels, spreads and mismatched item counts leave the tab contents reachable but prevent unsafe rewrites', () => {
  for (const input of [
    '<Tabs items={loadItems()}><Tab title="First">X</Tab></Tabs>',
    '<Tabs items={["First", "Second"]}><Tab>X</Tab></Tabs>',
    '<Tabs {...props}><Tab label="First">X</Tab></Tabs>',
    '<Tabs><Tab value={compute()}>X</Tab><Tab>Y</Tab></Tabs>',
  ]) {
    const node = block(input);
    const group = tabs(node)!;
    assert.equal(group.editable, false);
    assert.equal(group.labels.length, node.childCount);
    assert.equal(addTab(node, 'Third'), undefined);
    assert.equal(removeTab(node, 0), undefined);
    assert.equal(renameTab(node, 0, 'Third'), undefined);
  }
});

test('tab operations protect the last tab and reject invalid indices or ambiguous names', () => {
  const node = block('<Tabs><Tab>Only</Tab></Tabs>');
  assert.equal(removeTab(node, 0), undefined);
  assert.equal(renameTab(node, 99, 'Third'), undefined);
  assert.equal(renameTab(node, 0, '  '), undefined);
  const named = renameTab(node, 0, 'First')!;
  assert.deepEqual(tabs(named)?.labels, ['First']);
  assert.equal(addTab(named, 'First'), undefined);
  assert.equal(addTab(named, 'line\nbreak'), undefined);
});

test('mixed or arbitrary components fall back to a view showing all children', () => {
  for (const input of [
    '<Other><Tab>A</Tab></Other>',
    '<Tabs />',
    '<Tabs><Tab /></Tabs>',
    '<Tabs><Tab>A</Tab><Note>Explanation</Note></Tabs>',
    '<Tabs>\n\nIntro\n\n<Tab>A</Tab>\n\n</Tabs>',
  ])
    assert.equal(tabs(block(input)), undefined);
});

test('closing a tab keeps the current panel or selects its nearest neighbor', () => {
  const source =
    '<Tabs items={["A","B","C"]}><Tab>Alpha</Tab><Tab>Bravo</Tab><Tab>Charlie</Tab></Tabs>';
  const doc = parseMarkdown(source, 'mdx')!;
  const node = doc.child(0);
  for (const [active, removed, selected, text] of [
    [1, 0, 0, 'Bravo'],
    [1, 2, 1, 'Bravo'],
    [1, 1, 1, 'Charlie'],
    [2, 2, 1, 'Bravo'],
    [0, 0, 0, 'Bravo'],
  ] as const) {
    const pos = node.children
      .slice(0, active)
      .reduce((p, child) => p + child.nodeSize, 5);
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, pos),
      plugins: [history()],
    });
    const change = removeTabTransaction(state, 0, removed, active)!;
    const edited = state.apply(change.tr);
    assert.equal(change.active, selected);
    assert.equal(edited.selection.$from.index(1), selected);
    assert.equal(edited.selection.$from.parent.textContent, text);
    assert.equal(
      edited.selection.$from.parentOffset,
      active === removed ? 0 : 2
    );
    const restored = block(serializeMarkdown(edited.doc));
    assert.deepEqual(
      tabs(restored)?.labels,
      ['A', 'B', 'C'].toSpliced(removed, 1)
    );
    assert.ok(
      undo(edited, (tr) => {
        const previous = edited.apply(tr);
        assert.ok(previous.doc.eq(doc));
        assert.ok(previous.selection.eq(state.selection));
        assert.ok(redo(previous, (next) => assert.ok(next.doc.eq(edited.doc))));
      })
    );
  }
});

test('closing a tab without an items prop still protects the final panel', () => {
  const doc = parseMarkdown(
    'Intro\n\n<Tabs><Tab value="A">One</Tab><Tab value="B">Two</Tab></Tabs>',
    'mdx'
  )!;
  const state = EditorState.create({ doc });
  const pos = doc.child(0).nodeSize;
  const change = removeTabTransaction(state, pos, 0, 0)!;
  const next = state.apply(change.tr);
  assert.equal(next.doc.child(1).textContent, 'Two');
  assert.equal(next.doc.child(1).attrs.open, '<Tabs>');
  assert.equal(removeTabTransaction(next, pos, 0, 0), undefined);
});

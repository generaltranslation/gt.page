import assert from 'node:assert/strict';
import test from 'node:test';
import { history, redo, undo } from 'prosemirror-history';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import {
  applyLink,
  linkAddress,
  linkShortcut,
  linkTarget,
  linkText,
  removeLink,
} from '../src/editor/links.ts';
import { schema } from '../src/editor/schema.ts';

const href = 'https://example.org/guide';
const strong = schema.mark('strong');
const link = schema.mark('link', { href, title: 'A guide' });
const doc = schema.node(
  'doc',
  null,
  schema.node('paragraph', null, [
    schema.text('Read '),
    schema.text('the ', [link]),
    schema.text('guide', [link, strong]),
    schema.text(' today.'),
  ])
);

test('a caret or partial selection edits the whole link and keeps its title and formatting', () => {
  for (const selection of [
    TextSelection.create(doc, 6),
    TextSelection.create(doc, 12),
    TextSelection.create(doc, 13, 9),
  ]) {
    const state = EditorState.create({ doc, selection });
    const target = linkTarget(selection)!;
    assert.deepEqual(target, { from: 6, to: 15, href });
    assert.equal(linkText(state, target), 'the guide');
    const next = state.apply(
      applyLink(state, target, 'https://example.net', 'the guide')
    );
    const changed = schema.mark('link', {
      href: 'https://example.net',
      title: 'A guide',
    });
    assert.ok(
      next.doc
        .child(0)
        .child(1)
        .eq(schema.text('the ', [changed]))
    );
    assert.ok(
      next.doc
        .child(0)
        .child(2)
        .eq(schema.text('guide', [changed, strong]))
    );
    assert.equal(next.doc.textContent, doc.textContent);
    assert.equal(next.selection.from, target.to);
    assert.equal(next.selection.empty, true);
  }
});

test('a new label and destination undo together, and removing a link keeps its text', () => {
  const selection = TextSelection.create(doc, 9);
  let state = EditorState.create({ doc, selection, plugins: [history()] });
  const target = linkTarget(selection)!;
  state = state.apply(
    applyLink(state, target, 'mailto:editor@example.org', 'the 📚 guide')
  );
  const edited = state.doc;
  assert.equal(edited.textContent, 'Read the 📚 guide today.');
  assert.equal(
    edited.nodeAt(6)?.marks[0]?.attrs.href,
    'mailto:editor@example.org'
  );
  assert.ok(edited.rangeHasMark(13, 18, strong));
  assert.equal(state.selection.from, 18);
  assert.ok(
    undo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.doc.eq(doc));
  assert.ok(state.selection.eq(selection));
  assert.ok(
    redo(state, (tr) => {
      state = state.apply(tr);
    })
  );
  assert.ok(state.doc.eq(edited));
  state = state.apply(
    removeLink(state, linkTarget(TextSelection.create(edited, 7))!)
  );
  assert.equal(state.doc.textContent, edited.textContent);
  assert.ok(state.doc.rangeHasMark(13, 18, strong));
  assert.equal(state.doc.rangeHasMark(6, 18, schema.marks.link), false);
});

test('inserting at a caret respects stored marks and leaves the caret after the new link', () => {
  let state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, 15),
  });
  const target = linkTarget(state.selection)!;
  assert.deepEqual(target, { from: 15, to: 15 });
  state = state.apply(state.tr.addStoredMark(strong));
  state = state.apply(applyLink(state, target, 'https://example.net', ' too'));
  assert.equal(state.doc.textContent, 'Read the guide too today.');
  assert.ok(
    state.doc
      .nodeAt(15)
      ?.eq(
        schema.text(' too', [
          schema.mark('link', { href: 'https://example.net' }),
          strong,
        ])
      )
  );
  assert.equal(state.selection.from, 19);
  assert.ok(!schema.marks.link.isInSet(state.selection.$from.marks()));
  assert.ok(state.doc.child(0).child(2).eq(doc.child(0).child(2)));
});

test('Select All and labels containing breaks or objects preserve the document structure', () => {
  const title = schema.node('title', null, schema.text('Hello'));
  const body = schema.node('paragraph', null, [
    schema.text('A'),
    schema.node('hard_break'),
    schema.text('B'),
    schema.node('google_object', { label: 'Citation' }),
  ]);
  for (const blocks of [[title], [body], [title, body]]) {
    const original = schema.node('doc', null, blocks);
    const state = EditorState.create({
      doc: original,
      selection: new AllSelection(original),
    });
    const target = linkTarget(state.selection)!;
    assert.equal(
      linkText(state, target),
      blocks.length === 1 && blocks[0] === title ? 'Hello' : undefined
    );
    const next = state.apply(applyLink(state, target, href));
    assert.ok(next.doc.rangeHasMark(target.from, target.to, schema.marks.link));
    assert.ok(next.apply(removeLink(next, target)).doc.eq(original));
  }
  const code = schema.node(
    'doc',
    null,
    schema.node('code_block', null, schema.text('word'))
  );
  assert.equal(linkTarget(new AllSelection(code)), undefined);
});

test('link destinations accept web addresses, email and Markdown paths and reject unsafe schemes', () => {
  assert.equal(linkAddress(' example.org/guide ', false), href);
  assert.equal(
    linkAddress('hello@example.org', false),
    'mailto:hello@example.org'
  );
  assert.equal(
    linkAddress('mailto:hello@example.org?subject=Hi', false),
    'mailto:hello@example.org?subject=Hi'
  );
  for (const path of ['../guide.md', '#section', '/manual', 'guide.mdx#start'])
    assert.equal(linkAddress(path, true), path);
  assert.equal(linkAddress('folder/file', true, 'folder/file'), 'folder/file');
  assert.equal(linkAddress('/manual', false), undefined);
  for (const address of [
    '',
    'javascript:alert(1)',
    'data:text/html,hello',
    'ftp://example.org',
    '//example.org',
    'https://',
    'https://exa mple',
    'not a URL',
    'mailto:',
  ]) {
    assert.equal(linkAddress(address, false), undefined, address);
    assert.equal(linkAddress(address, true), undefined, address);
  }
});

test('the shortcuts handle both platforms and leave composing and unrelated key combinations alone', () => {
  function press(keys: KeyboardEventInit) {
    return linkShortcut({
      key: 'k',
      ctrlKey: false,
      metaKey: false,
      ...keys,
    } as KeyboardEvent);
  }
  assert.equal(press({ metaKey: true }), 'edit');
  assert.equal(press({ ctrlKey: true }), 'edit');
  assert.equal(press({ altKey: true, key: 'Enter' }), 'open');
  for (const keys of [
    {},
    { ctrlKey: true, altKey: true },
    { metaKey: true, shiftKey: true },
    { ctrlKey: true, isComposing: true },
    { key: 'Enter' },
    { key: 'Enter', altKey: true, ctrlKey: true },
  ])
    assert.equal(press(keys), undefined);
});

test('the link popover respects permissions and never opens relative paths on the editor origin', async () => {
  const {
    module: { LinkPopover },
  } = await runnerImport<typeof import('../src/editor/LinkPopover.tsx')>(
    './src/editor/LinkPopover.tsx',
    { configFile: false }
  );
  const state = EditorState.create({
    doc,
    selection: TextSelection.create(doc, 9),
  });
  const target = { ...linkTarget(state.selection)!, href: '../guide.md' };
  function render(editable: boolean, canCopy: boolean, editing = false) {
    return renderToStaticMarkup(
      createElement(LinkPopover, {
        view: { state } as EditorView,
        panel: { target, editing },
        editable,
        canCopy,
        onEdit() {},
        onDismiss() {},
      })
    );
  }
  const readOnly = render(false, true);
  assert.match(readOnly, /Copy link/);
  assert.doesNotMatch(readOnly, /Edit link|Remove link|<a\b/);
  assert.doesNotMatch(render(false, false), /<button\b/);
  assert.match(render(true, true), /Copy link.*Edit link.*Remove link/);
  assert.match(
    render(true, true, true),
    /<form.*value="the guide".*value="\.\.\/guide\.md".*type="submit".*Apply link/
  );
});

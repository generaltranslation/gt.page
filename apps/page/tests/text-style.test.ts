import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChangeEvent, FocusEvent } from 'react';
import {
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { schema } from '../src/editor/schema.ts';
import { textStylePicker } from '../src/editor/textStyle.ts';

function editor(state: EditorState) {
  const view = {
    state,
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
    },
    focused: false,
    focus() {
      view.focused = true;
    },
  };
  return view;
}

function styleChange(value: string, focused: HTMLOptionElement | null = null) {
  const currentTarget = {
    value,
    querySelector: (selector: string) =>
      selector === 'option:focus' ? focused : null,
    contains: (node: Node | null) => node !== null && node === focused,
  } as unknown as HTMLSelectElement;
  return { currentTarget } as ChangeEvent<HTMLSelectElement>;
}

test('a caret in existing text leaves the block and selection unchanged', () => {
  for (const [type, style] of [
    ['paragraph', 'title'],
    ['heading', '0'],
    ['title', 'code'],
    ['code_block', '2'],
  ] as const) {
    const block = schema.node(type, null, schema.text('Field notes'));
    const doc = schema.node('doc', null, [block]);
    for (const pos of [1, 5, 1 + block.content.size]) {
      const selection = TextSelection.create(doc, pos);
      const state = EditorState.create({ doc, selection });
      const view = editor(state);
      textStylePicker(view).onChange(styleChange(style));
      assert.ok(view.state === state, `${type} changed at position ${pos}`);
      assert.ok(view.focused);
    }
  }
});

test('the text style popup returns typing to the selected text when it closes', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, schema.text('Old title')),
  ]);
  const selection = TextSelection.create(doc, 4, 1);
  const view = editor(EditorState.create({ doc, selection }));
  const picker = textStylePicker(view);
  const option = {} as HTMLOptionElement;
  const change = styleChange('title', option);
  const select = change.currentTarget;
  function focus(target: Element, relatedTarget: Element | null) {
    picker.onFocus({
      target,
      currentTarget: select,
      relatedTarget,
    } as FocusEvent<HTMLSelectElement>);
  }

  // Tab into the picker and navigate its options before committing.
  focus(select, null);
  focus(option, select);
  focus({} as HTMLOptionElement, option);
  assert.ok(!view.focused);
  picker.onChange(change);
  assert.ok(!view.focused);
  focus(select, option);
  assert.ok(view.focused);
  assert.ok(view.state.selection.eq(selection));
  const typed = view.state.apply(view.state.tr.insertText('New'));
  assert.equal(typed.doc.child(0).type, schema.nodes.title);
  assert.equal(typed.doc.textContent, 'New title');
});

test('a native picker without focusable options returns typing on change', () => {
  const view = editor(EditorState.create({ schema }));
  textStylePicker(view).onChange(styleChange('title'));
  assert.ok(view.focused);
  const typed = view.state.apply(view.state.tr.insertText('Hello'));
  assert.ok(
    typed.doc.child(0).eq(schema.node('title', null, schema.text('Hello')))
  );
});

test('MDX drafts expose an editable source style distinct from fenced code', () => {
  const doc = schema.node('doc', { format: 'mdx' }, schema.node('paragraph'));
  const view = editor(EditorState.create({ doc }));
  const source = (item: { value: string | number }) => item.value === 'mdx';
  assert.ok(textStylePicker(view).options.some(source));
  assert.ok(!textStylePicker(view, true).options.some(source));
  assert.ok(
    !textStylePicker(editor(EditorState.create({ schema }))).options.some(
      source
    )
  );
  textStylePicker(view).onChange(styleChange('mdx'));
  assert.equal(view.state.doc.firstChild?.type, schema.nodes.mdx_block);
  assert.equal(textStylePicker(view).value, 'mdx');
  textStylePicker(view).onChange(styleChange('code'));
  assert.equal(view.state.doc.firstChild?.type, schema.nodes.code_block);
});

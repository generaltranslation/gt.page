import type { ChangeEvent, FocusEvent } from 'react';
import { setBlockType } from 'prosemirror-commands';
import type { EditorView } from 'prosemirror-view';
import { schema } from './schema.ts';
import { toolbar } from './messages.en-US.ts';
import { formatMessage } from './locale.ts';

const textStyles = [
  { value: 0, label: toolbar.normal },
  { value: 'title', label: toolbar.title },
  ...[1, 2, 3, 4, 5, 6].map((value) => ({
    value,
    label: formatMessage(toolbar.heading, { level: value }),
  })),
  { value: 'code', label: toolbar.codeBlock },
];
const mdxStyles = [...textStyles, { value: 'mdx', label: toolbar.mdxSource }];

function textStyle(kind: string) {
  if (kind === 'title') return setBlockType(schema.nodes.title);
  if (kind === 'code') return setBlockType(schema.nodes.code_block);
  if (kind === 'mdx') return setBlockType(schema.nodes.mdx_block);
  return +kind
    ? setBlockType(schema.nodes.heading, { level: +kind })
    : setBlockType(schema.nodes.paragraph);
}

export function textStylePicker(
  view: Pick<EditorView, 'state' | 'dispatch' | 'focus'>,
  linked = false
) {
  const parent = view.state.selection.$from.parent;
  const value =
    parent.type === schema.nodes.title
      ? 'title'
      : parent.type === schema.nodes.heading
        ? parent.attrs.level
        : parent.type === schema.nodes.mdx_block
          ? 'mdx'
          : parent.type === schema.nodes.code_block
            ? 'code'
            : 0;

  return {
    value,
    options: linked
      ? textStyles.filter((item) => item.value !== 'code')
      : view.state.doc.attrs.format === 'mdx'
        ? mdxStyles
        : textStyles,
    onChange({ currentTarget }: ChangeEvent<HTMLSelectElement>) {
      const { state } = view;
      const { empty, $from } = state.selection;
      if (!empty || $from.parent.content.size === 0) {
        const command = textStyle(currentTarget.value);
        command(state, view.dispatch);
      }
      // A base-select popup returns focus from the option to the select
      // after change. Native pickers without focusable options are done now.
      if (!currentTarget.querySelector('option:focus')) view.focus();
    },
    onFocus({
      target,
      currentTarget,
      relatedTarget,
    }: FocusEvent<HTMLSelectElement>) {
      if (target === currentTarget && currentTarget.contains(relatedTarget))
        view.focus();
    },
  };
}

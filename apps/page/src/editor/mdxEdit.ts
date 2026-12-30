import { closeHistory } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { Selection, TextSelection, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { editorErrors } from './errors.ts';
import type { SourceRequest, SourceTarget } from './jsxView.ts';
import { formatMessage, UserError } from './locale.ts';
import { parseJsxSpan, parseMarkdown } from './markdown.ts';
import { tabName } from './mdxTabs.ts';
import { mdx } from './messages.en-US.ts';
import { schema } from './schema.ts';
import { serializeMarkdown } from './serializeMarkdown.ts';

export function tabsTemplate() {
  const labels = [tabName(1), tabName(2)];
  return (
    '<Tabs items={' +
    JSON.stringify(labels) +
    '}>\n' +
    labels
      .map(
        (label) =>
          '  <Tab value="' + label + '">\n    ' + mdx.example + '\n  </Tab>'
      )
      .join('\n\n') +
    '\n</Tabs>'
  );
}

export function targetSource(target?: SourceTarget) {
  if (
    !target ||
    (target.node.textContent === '/jsx' && target.node.isTextblock)
  )
    return '<Note>\n  ' + mdx.example + '\n</Note>';
  return target.node.isTextblock
    ? target.node.textContent
    : serializeMarkdown(target.node, 'source');
}

function parse(source: string) {
  try {
    return parseMarkdown(source, 'source')!;
  } catch (error) {
    const { line, column, message } = error as {
      line?: number;
      column?: number;
      message?: string;
    };
    const start = message?.match(/\((\d+):(\d+)-\d+:\d+\)$/);
    const point = {
      line: line ?? Number(start?.[1]),
      column: column ?? Number(start?.[2]),
    };
    const location =
      point.line && point.column
        ? ' ' + formatMessage(mdx.location, point)
        : '';
    throw new UserError(editorErrors.mdx + location);
  }
}

// Full-document source editing should not discard formatting on untouched
// paragraphs, e.g. a page title and an H1 have identical Markdown.
function retainUnchanged(before: Node, after: Node) {
  const original = before.children;
  const blocks = [...after.children];
  let start = 0;
  function retain(i: number, j: number) {
    const a = original[i],
      b = blocks[j];
    if (!a || !b || !(a.eq(b) || serializeMarkdown(a) === serializeMarkdown(b)))
      return false;
    blocks[j] = a;
    return true;
  }
  while (retain(start, start)) start++;
  for (
    let i = original.length - 1, j = blocks.length - 1;
    i >= start && j >= start && retain(i, j);
    i--, j--
  ) {
    /* matched suffix */
  }
  return blocks;
}

export function sourceEdit(
  state: EditorState,
  request: SourceRequest,
  source: string,
  document = false
) {
  if (state.doc !== request.state.doc)
    throw new UserError(editorErrors.mdxChanged);
  const { target } = request;
  const tr = closeHistory(state.tr);
  if (target && !document && !target.node.isTextblock && !source.trim())
    return tr
      .delete(target.pos, target.pos + target.node.nodeSize)
      .scrollIntoView();
  if (document) {
    const blocks = retainUnchanged(state.doc, parse(source));
    tr.replaceWith(0, state.doc.content.size, blocks);
    tr.setSelection(Selection.atStart(tr.doc));
  } else {
    let element: Node;
    if (target?.node.type === schema.nodes.mdx_span) {
      const span = parseJsxSpan(source);
      if (!span) throw new UserError(editorErrors.jsx);
      element = span.mark(target.node.marks);
    } else {
      const doc = parse(source);
      if (
        doc.childCount !== 1 ||
        doc.firstChild?.type !== schema.nodes.mdx_component
      )
        throw new UserError(editorErrors.jsx);
      element = doc.firstChild;
    }
    if (target) {
      tr.replaceWith(target.pos, target.pos + target.node.nodeSize, element);
      const { selection } = request.state;
      const inside =
        selection.head > target.pos &&
        selection.head < target.pos + target.node.nodeSize;
      const offset = inside
        ? Math.min(selection.head - target.pos, element.nodeSize - 1)
        : 1;
      tr.setSelection(Selection.near(tr.doc.resolve(target.pos + offset)));
    } else {
      tr.setSelection(request.state.selection).replaceSelectionWith(
        element,
        false
      );
    }

    // ProseMirror normally puts the caret after the inserted block, which
    // can put a new tab group in its last panel. Select the first prompt.
    if (
      (!target || target.node.isTextblock) &&
      (source === tabsTemplate() || source === targetSource())
    ) {
      const { from, to } = request.state.selection;
      const start = target?.pos ?? tr.mapping.map(from, -1);
      const end = target ? start + element.nodeSize : tr.mapping.map(to);
      tr.doc.nodesBetween(start, end, (node, pos) => {
        if (node !== element) return;
        const { $from } = Selection.near(tr.doc.resolve(pos + 1));
        if ($from.parent.textContent === mdx.example)
          tr.setSelection(
            TextSelection.create(tr.doc, $from.start(), $from.end())
          );
        return false;
      });
    }
  }
  if (state.doc.attrs.format !== 'mdx') tr.setDocAttribute('format', 'mdx');
  return tr.scrollIntoView();
}

export function renderLine(view: EditorView, target: SourceTarget) {
  let source = target.node.textContent.trim();
  if (source === '/jsx') return false;
  if (source === '/tabs' || source === '<Tabs>') source = tabsTemplate();
  else {
    const tag = /^<([\w.:-]+)(?:\s[^<>]*)?>$/.exec(source);
    if (tag && !source.endsWith('/>')) source += '\n\n</' + tag[1] + '>';
  }
  const { state } = view;
  let tr;
  try {
    tr = sourceEdit(state, { state, target }, source);
  } catch {
    return false;
  }
  view.dispatch(tr);
  return true;
}

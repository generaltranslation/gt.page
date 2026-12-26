import type { Mark } from 'prosemirror-model';
import type { Command, EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import {
  isFontSize,
  maxFontSize,
  minFontSize,
  pixelsToPoints,
  schema,
} from './schema.ts';

const size = schema.marks.font_size;
type SizeView = Pick<EditorView, 'state' | 'nodeDOM'>;

// Unmarked text follows the stylesheet, including responsive headings and
// custom editors. Show the nearest whole point until a size is set explicitly.
function points(marks: readonly Mark[], pos: number, view?: SizeView) {
  const mark = size.isInSet(marks);
  if (mark) return Number(mark.attrs.pt);
  const node = view?.nodeDOM(pos);
  if (!node) return;
  const element = node instanceof Element ? node : node.parentElement;
  if (!element) return;
  const px = parseFloat(getComputedStyle(element).fontSize);
  return Math.round(pixelsToPoints(px));
}

function forEachRun(
  { doc, selection, storedMarks }: EditorState,
  visit: (from: number, to: number, marks: readonly Mark[], pos: number) => void
) {
  const { from, to, empty, $from } = selection;
  if (empty) {
    if (!$from.parent.type.allowsMarkType(size)) return;
    const marks = storedMarks ?? $from.marks();
    // At a boundary ProseMirror inherits marks from the preceding text.
    const index = $from.index() - (!$from.textOffset && $from.index() ? 1 : 0);
    const pos = $from.parent.childCount
      ? $from.posAtIndex(index)
      : $from.before();
    visit(from, to, marks, pos);
    return;
  }
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (node.isText && parent?.type.allowsMarkType(size))
      visit(
        Math.max(pos, from),
        Math.min(pos + node.nodeSize, to),
        node.marks,
        pos
      );
  });
}

// An empty field represents mixed sizes. Disable the controls when nothing
// can be sized, such as an image selection or a code block.
export function selectedFontSize(view: SizeView) {
  let value: number | '' | undefined;
  forEachRun(view.state, (_, __, marks, pos) => {
    if (value === '') return;
    const pt = points(marks, pos, view);
    value = value === undefined || value === pt ? pt : '';
  });
  return value;
}

export function changeFontSize(
  change: number | 'increase' | 'decrease'
): Command {
  return (state, dispatch, view) => {
    const tr = state.tr;
    forEachRun(state, (from, to, marks, pos) => {
      let pt = change;
      if (typeof pt !== 'number') {
        const current = points(marks, pos, view);
        if (current === undefined) return;
        const next = Number(
          (current + (pt === 'increase' ? 1 : -1)).toFixed(2)
        );
        pt = Math.min(maxFontSize, Math.max(minFontSize, next));
      }
      if (!isFontSize(pt)) return;
      const mark = size.create({ pt });
      if (from === to) tr.addStoredMark(mark);
      else tr.addMark(from, to, mark);
    });
    if (!tr.docChanged && !tr.storedMarksSet) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

// Continue typing at the chosen size in a new paragraph or list item. A
// heading or title still returns to normal body text on Enter.
export function keepFontSizeOnEnter(enter: Command): Command {
  return (state, dispatch, view) => {
    const { $from, empty } = state.selection;
    const mark = size.isInSet(state.storedMarks ?? $from.marks());
    if (
      !dispatch ||
      !mark ||
      !empty ||
      $from.parent.type !== schema.nodes.paragraph
    )
      return enter(state, dispatch, view);
    return enter(state, (tr) => dispatch(tr.addStoredMark(mark)), view);
  };
}

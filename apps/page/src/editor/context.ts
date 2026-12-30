import type { ResolvedPos } from 'prosemirror-model';
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
} from 'prosemirror-state';
import { schema } from './schema.ts';
import { locale } from './locale.ts';

let wordBreaks: Intl.Segmenter | undefined;

export const mac = /Mac|iPhone|iPad/.test(navigator.platform);

export function shortcut(key: string, shift = false) {
  return mac
    ? (shift ? '⇧⌘' : '⌘') + key
    : (shift ? 'Ctrl+Shift+' : 'Ctrl+') + key;
}

// A link can span multiple text nodes with different formatting.
export function linkAt(pos: ResolvedPos) {
  const link = schema.marks.link.isInSet(pos.nodeAfter?.marks ?? []);
  if (!link) return;
  let first = pos.index();
  let end = first + 1;
  while (first && link.isInSet(pos.parent.child(first - 1).marks)) first--;
  while (
    end < pos.parent.childCount &&
    link.isInSet(pos.parent.child(end).marks)
  )
    end++;
  return {
    href: String(link.attrs.href),
    from: pos.posAtIndex(first),
    to: pos.posAtIndex(end),
  };
}

export function selectedLink(selection: Selection) {
  const link = linkAt(selection.$from);
  if (link && link.to >= selection.to) return link;
}

type Hit = { pos: number; inside: number; affinity: number };

export function contextSelection({ doc, selection }: EditorState, hit: Hit) {
  const { pos, inside, affinity } = hit;
  const node = inside < 0 ? null : doc.nodeAt(inside);
  const atom = node?.isAtom && NodeSelection.isSelectable(node);
  const at = atom ? inside : affinity < 0 ? pos - 1 : pos;
  if (at >= selection.from && at < selection.to) return selection;
  if (atom) return NodeSelection.create(doc, inside);

  const point = doc.resolve(pos);
  if (
    point.parent.inlineContent &&
    affinity &&
    at >= point.start() &&
    at < point.end()
  ) {
    const link = linkAt(doc.resolve(at));
    if (link) return TextSelection.create(doc, link.from, link.to);
    // Keep inline marks transparent and hard breaks one character wide.
    const block = point.parent;
    const text = block.textBetween(0, block.content.size, '', '\ufffc');
    wordBreaks ??= new Intl.Segmenter(locale, { granularity: 'word' });
    const word = wordBreaks.segment(text).containing(at - point.start());
    if (word?.isWordLike) {
      const from = point.start() + word.index;
      return TextSelection.create(doc, from, from + word.segment.length);
    }
  }
  return Selection.near(point);
}

export const clearFormatting: Command = ({ selection, tr }, dispatch) => {
  const { from, to } = selection;
  if (from === to) return false;
  tr.removeMark(from, to);
  if (!tr.docChanged) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

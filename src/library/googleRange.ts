import type { CommentSelection } from '../editor/linked.ts';
import { schema } from '../editor/schema.ts';
import type { GoogleTab } from './googleTypes.ts';

// Use the exact selected occurrence. List wrappers and cell boundaries have
// different sizes in the editor and Docs, so each textblock has its own origin.
export function googleCommentRange(
  tab: GoogleTab,
  { from, to, quote }: CommentSelection
) {
  if (
    !tab.id ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 1 ||
    to <= from ||
    !quote.trim() ||
    /[\uD800-\uDFFF\uFFFC]/u.test(quote)
  )
    return;
  const doc = schema.nodeFromJSON(tab.content);
  if (to >= doc.content.size) return;

  let index = 0;
  let startIndex = 0;
  let endIndex = 0;
  let valid = doc.textBetween(from, to, '\n', '\n') === quote;
  doc.descendants((node, pos) => {
    if (!valid) return false;
    const end = pos + node.nodeSize;
    if (node.type === schema.nodes.google_cell && pos < to && end > from) {
      if (from <= pos || to >= end) valid = false;
    }
    if (!node.isTextblock) return;
    const source = tab.paragraphs[index++];
    const start = pos + 1;
    if (end <= from || start > to) return false;
    if (
      !source ||
      source.invalidOffsets ||
      source.start < 1 ||
      !Number.isSafeInteger(source.start) ||
      !Number.isSafeInteger(source.end) ||
      source.end !== source.start + node.content.size + 1 ||
      node.children.some((n) => !n.isText && n.type !== schema.nodes.hard_break)
    ) {
      valid = false;
      return false;
    }
    if (from >= start) startIndex = source.start + (from - start);
    if (to < end) endIndex = source.start + (to - start);
    return false;
  });
  // The quote includes one LF per paragraph boundary. Any extra gap in the
  // corresponding Docs range would include content absent from this view.
  if (
    !valid ||
    index !== tab.paragraphs.length ||
    !startIndex ||
    endIndex - startIndex !== quote.length
  )
    return;
  return { tabId: tab.id, startIndex, endIndex };
}

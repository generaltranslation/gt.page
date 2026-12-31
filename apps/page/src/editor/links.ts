import { closeHistory } from 'prosemirror-history';
import {
  AllSelection,
  TextSelection,
  type EditorState,
  type Selection,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { autoLinkHref } from './autolink.ts';
import { linkAt, selectedLink } from './context.ts';
import { findHeading, scrollToHeading } from './headings.ts';
import { markdownUrl, safeUrl, schema } from './schema.ts';
import { textChanges } from './textChanges.ts';

export type LinkTarget = { from: number; to: number; href?: string };

export function linkSelection(selection: Selection) {
  // Select All includes the block boundaries. Only edit the inline content.
  if (selection instanceof AllSelection)
    selection = TextSelection.between(selection.$from, selection.$to);
  if (!(selection instanceof TextSelection)) return;
  const { $from, $to } = selection;
  let allowed = $from.parent.type.allowsMarkType(schema.marks.link);
  if (!$from.sameParent($to)) {
    $from.doc.nodesBetween(selection.from, selection.to, (node) => {
      if (node.isTextblock && !node.type.allowsMarkType(schema.marks.link))
        allowed = false;
      return !node.isTextblock && allowed;
    });
  }
  if (allowed) return selection;
}

export function linkTarget(selection: Selection): LinkTarget | undefined {
  const range = linkSelection(selection);
  if (range) return selectedLink(range) ?? { from: range.from, to: range.to };
}

// A single-line field can't represent hard breaks or embedded Google objects.
export function linkText({ doc }: EditorState, { from, to }: LinkTarget) {
  const text = doc.textBetween(from, to);
  if (text.length === to - from) return text;
}

export function linkAddress(
  address: string,
  markdown: boolean,
  prior?: string
) {
  const value = address.trim();
  if (!value) return;
  // Keep relative repository links as written.
  if (
    markdown &&
    !safeUrl(value) &&
    markdownUrl(value) &&
    (value === prior ||
      /^(?:[#/?]|\.{1,2}\/)|\.(?:mdx?|markdown)(?:[?#]|$)/i.test(value))
  )
    return value;
  const href = autoLinkHref(value);
  if (href) return href;
  if (/^mailto:/i.test(value)) {
    if (autoLinkHref(value.split('?')[0]!)) return value;
    return;
  }
  // Explicit links may also point to intranet hosts or contain spaces in a path.
  if (/^[\\/?#]/.test(value)) return;
  if (
    /^[a-z][\w+.-]*:/i.test(value) &&
    !safeUrl(value) &&
    !/^localhost:\d+/i.test(value)
  )
    return;
  const url = safeUrl(value) ? value : 'https://' + value;
  const parsed = URL.parse(url);
  // Chrome escapes a space in the host instead of rejecting it.
  if (
    parsed &&
    !parsed.username &&
    !parsed.password &&
    !parsed.hostname.includes('%')
  )
    return url;
}

export function canOpenLink(href: string) {
  return safeUrl(href) && URL.canParse(href) && window.top === window;
}

// The host opens files beside the document. The editor can't resolve them.
export type OpenFile = (href: string) => void;

// What opening a link does, or nothing if it has no reachable destination.
export function linkAction(
  href: string,
  view: EditorView,
  openFile?: OpenFile
): (() => void) | undefined {
  if (canOpenLink(href))
    return () => window.open(href, '_blank', 'noopener,noreferrer');
  if (href.startsWith('#')) {
    const heading = findHeading(view, href);
    return heading && (() => scrollToHeading(heading));
  }
  if (openFile && !safeUrl(href) && markdownUrl(href))
    return () => openFile(href);
}

export function linkShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.shiftKey) return;
  if (event.altKey) {
    if (!event.metaKey && !event.ctrlKey && event.key === 'Enter')
      return 'open';
  } else if (
    event.metaKey !== event.ctrlKey &&
    event.key.toLowerCase() === 'k'
  ) {
    return 'edit';
  }
}

// Change the label and destination together, preserving the formatting of
// unchanged runs. An omitted label means apply the link to the selection.
export function applyLink(
  state: EditorState,
  { from, to }: LinkTarget,
  href: string,
  text?: string
) {
  const tr = closeHistory(state.tr);
  const link = linkAt(state.doc.resolve(from));
  const title =
    link?.from === from && link.to === to
      ? schema.marks.link.isInSet(state.doc.nodeAt(from)!.marks)?.attrs.title
      : null;
  const before = text !== undefined ? linkText(state, { from, to }) : undefined;
  if (text && before !== undefined && text !== before) {
    for (const edit of textChanges(before, text).toReversed())
      tr.insertText(
        text.slice(edit.at, edit.end),
        from + edit.from,
        from + edit.to
      );
    to = from + text.length;
  }
  tr.addMark(from, to, schema.mark('link', { href, title }));
  return tr.setSelection(TextSelection.create(tr.doc, to)).scrollIntoView();
}

export function removeLink(state: EditorState, { from, to }: LinkTarget) {
  return closeHistory(state.tr).removeMark(from, to, schema.marks.link);
}

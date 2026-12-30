import { closeHistory } from 'prosemirror-history';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import {
  AllSelection,
  NodeSelection,
  TextSelection,
  type EditorState,
  type Transaction,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { autoLinkHref } from './autolink.ts';
import { applyLink, linkSelection } from './links.ts';
import { schema } from './schema.ts';

// The Markdown grammar is sizeable. Keep ordinary typing, links, internal
// copies and plain text on the synchronous path without loading it.
let parser: typeof import('./markdown.ts') | undefined;

export async function loadMarkdown() {
  return (parser ??= await import('./markdown.ts'));
}

type PasteTarget = Pick<EditorView, 'state' | 'dispatch'>;
type ClipboardView = PasteTarget &
  Pick<EditorView, 'isDestroyed' | 'pasteHTML' | 'pasteText'>;
type ClipboardData = Pick<DataTransfer, 'getData'>;
export type PasteUrl = (text: string, fallback: () => void) => boolean;

function sameTarget(view: ClipboardView, { doc, selection }: EditorState) {
  return (
    !view.isDestroyed &&
    view.state.doc === doc &&
    view.state.selection.eq(selection)
  );
}

export function openCopiedParagraph(
  slice: Slice,
  view: Pick<EditorView, 'state'>
) {
  // Select All includes the paragraph boundaries. Copy a lone paragraph as
  // if its text had been selected directly so it pastes inline.
  const block = slice.content.firstChild;
  if (
    view.state.selection instanceof AllSelection &&
    slice.content.childCount === 1 &&
    block?.type === schema.nodes.paragraph &&
    block.content.size
  )
    return Slice.maxOpen(slice.content);
  return slice;
}

function titlePaste(state: EditorState, { content }: Slice) {
  const { doc, selection } = state;
  const { $from, $to } = selection;
  const wholeTitle =
    selection instanceof AllSelection &&
    doc.childCount === 1 &&
    doc.child(0).type === schema.nodes.title;
  if (
    !wholeTitle &&
    ($from.parent.type !== schema.nodes.title || !$from.sameParent($to))
  )
    return;

  // A closed paragraph would replace the title block. Insert only its inline
  // content, keeping marks and line breaks. Leave lists and images intact.
  const inline: Node[] = [];
  for (const node of content.content) {
    if (node.isInline) inline.push(node);
    else if (node.isTextblock) {
      if (!node.content.size) continue;
      if (inline.length) {
        if (wholeTitle) return;
        inline.push(schema.nodes.hard_break.create());
      }
      for (const child of node.children) inline.push(child);
    } else return;
  }
  if (!inline.length) return;

  const tr = state.tr;
  if (wholeTitle)
    tr.setSelection(TextSelection.create(doc, 1, doc.content.size - 1));
  return tr.replaceSelection(new Slice(Fragment.from(inline), 0, 0));
}

function imagePaste(state: EditorState, { content }: Slice) {
  const image = content.firstChild;
  if (content.childCount !== 1 || image?.type !== schema.nodes.image) return;

  // At the end of a document ProseMirror selects the pasted image. Keep it
  // and advance the selection to the new copy on each subsequent paste.
  const { selection, tr } = state;
  if (
    selection instanceof NodeSelection &&
    selection.node.type === image.type
  ) {
    tr.insert(selection.to, image);
    return tr.setSelection(NodeSelection.create(tr.doc, selection.to));
  }
  return tr.replaceSelectionWith(image, false);
}

function dispatchPaste(view: PasteTarget, tr: Transaction) {
  // Keep each paste separate from previous edits in the undo history.
  view.dispatch(
    closeHistory(tr)
      .setMeta('paste', true)
      .setMeta('uiEvent', 'paste')
      .scrollIntoView()
  );
  return true;
}

export function pasteSlice(view: PasteTarget, slice: Slice) {
  const tr = imagePaste(view.state, slice) ?? titlePaste(view.state, slice);
  return !!tr && dispatchPaste(view, tr);
}

// Link copies can supply only a URI list. Ignore its comment lines, but
// never turn a list of several URLs into a request for just the first one.
function uriList(data: ClipboardData) {
  return data.getData('text/uri-list').replace(/^#.*$/gm, '').trim();
}

function pasteLink(
  view: ClipboardView,
  text: string,
  html: string,
  open?: PasteUrl
) {
  const url = text.trim();
  if (!url || /\s/.test(url)) return false;
  const { state } = view;
  const { doc, selection } = state;
  const target = linkSelection(selection);
  const marks = state.storedMarks ?? selection.$from.marks();
  if (
    [schema.marks.code, schema.marks.mdx_inline].some((mark) =>
      target && !target.empty
        ? doc.rangeHasMark(target.from, target.to, mark)
        : mark.isInSet(marks)
    )
  )
    return false;

  const href = autoLinkHref(url);
  function insert() {
    // At a caret, let ProseMirror preserve the original rich link and label.
    if (!target || (target.empty && html) || !href) return false;
    return dispatchPaste(
      view,
      applyLink(view.state, target, href, target.empty ? url : undefined)
    );
  }

  // The host may discover there's no Markdown after the paste event ends.
  // Replay the captured clipboard formats only at the original selection.
  function fallback() {
    if (!sameTarget(view, state)) return;
    if (insert()) return;
    if (html) view.pasteHTML(html);
    else view.pasteText(text);
  }

  // A text selection is the label for the link. A standalone URL can still
  // open in the host at a caret or after Select All.
  if (
    open &&
    (selection.empty || selection instanceof AllSelection) &&
    (/^https?:\/\//i.test(href ?? '') || /^https:\/[^/]/i.test(url)) &&
    open(url, fallback)
  )
    return true;
  return insert();
}

// Keep the common prose path synchronous, even across paragraphs. These are
// hints only. The parser still decides whether a candidate has formatting.
function mayBeMarkdown(source: string) {
  return (
    /^[ \t]*(?:#{1,6}(?:\s|$)|>|(?:[-+*]|\d+[.)])(?:\s|$)|-[-|:]|=|[|:][ |:]*-|_[ \t]+_)/m.test(
      source
    ) ||
    /^(?:import|export)\s/m.test(source) ||
    /<[\w>]|~~|`|\*\S|(?:^|\W)_\S|\]\(|\]\[|\]:/.test(source)
  );
}

export function pasteMarkdown(
  view: ClipboardView,
  data: ClipboardData | null,
  plain: boolean,
  linked = false,
  onPasteUrl?: PasteUrl
) {
  const { state } = view;
  if (!data || plain || state.selection.$from.parent.type.spec.code)
    return false;

  const html = data.getData('text/html');
  if (/\bdata-pm-slice\s*=/i.test(html)) return false;
  const mdx = data.getData('text/mdx');
  const md = data.getData('text/markdown');
  const text = data.getData('text/plain');
  const source = mdx || md || text;
  if (
    !mdx &&
    !md &&
    pasteLink(
      view,
      /\S/.test(source) ? source : uriList(data),
      html,
      linked ? undefined : onPasteUrl
    )
  )
    return true;
  if (linked) return false;
  // Source editors often include syntax highlighting alongside the raw text.
  // Let ProseMirror keep the original formatting of other HTML selections.
  if (
    html &&
    !mdx &&
    !md &&
    (!/<pre\b|white-space\s*:\s*pre\b/i.test(html) ||
      /<(?:a|h[1-6]|img|strong|em|ul|ol|table|blockquote)\b/i.test(html))
  )
    return false;
  if (!source.trim()) return false;
  const mode = mdx ? 'mdx' : md ? 'md' : 'paste';
  if (!parser) {
    if (mode === 'paste' && !mayBeMarkdown(source)) return false;
    // ClipboardData is cleared after the event. Capture the alternatives in
    // case this is ordinary text or the first parser download fails.
    void loadMarkdown()
      .catch(() => undefined)
      .then((loaded) => {
        if (!sameTarget(view, state)) return;
        if (loaded && insertMarkdown(view, loaded, source, mode, html, text))
          return;
        if (html) view.pasteHTML(html);
        else view.pasteText(text || source);
      });
    return true;
  }
  return insertMarkdown(view, parser, source, mode, html, text);
}

function insertMarkdown(
  view: ClipboardView,
  { parseMarkdown }: typeof import('./markdown.ts'),
  source: string,
  mode: 'mdx' | 'md' | 'paste',
  html: string,
  text: string
) {
  const { state } = view;
  let parsed: Node | undefined;
  try {
    parsed = parseMarkdown(source, mode);
  } catch {
    // Some applications provide only the source MIME type. ProseMirror can
    // fall back on its own when HTML or plain text is also on the clipboard.
    return !html && !text && view.pasteText(source);
  }
  if (!parsed) return false;

  // Opening a list or heading at a caret inside a paragraph would flatten it.
  const paragraph =
    parsed.childCount === 1 &&
    parsed.firstChild?.type === schema.nodes.paragraph;
  const slice = paragraph
    ? Slice.maxOpen(parsed.content)
    : new Slice(parsed.content, 0, 0);
  const tr =
    (paragraph && titlePaste(state, slice)) || state.tr.replaceSelection(slice);
  if (state.doc.attrs.format !== 'mdx') tr.setDocAttribute('format', 'mdx');
  return dispatchPaste(view, tr);
}

async function readClipboard(plain: boolean) {
  const { clipboard } = navigator;
  const formats = new Map<string, string>();
  if (plain || typeof clipboard.read !== 'function')
    formats.set('text/plain', await clipboard.readText());
  else {
    const [item] = await clipboard.read();
    for (const type of [
      'text/mdx',
      'text/markdown',
      'text/html',
      'text/plain',
      'text/uri-list',
    ]) {
      if (item?.types.includes(type))
        formats.set(type, await (await item.getType(type)).text());
    }
  }
  return { getData: (type: string) => formats.get(type) ?? '' };
}

export async function clipboardAction(
  view: EditorView,
  action: 'cut' | 'copy' | 'paste' | 'pastePlain',
  linked = false,
  onPasteUrl?: PasteUrl
): Promise<boolean> {
  const focused = () => !view.isDestroyed && view.hasFocus();
  if (!focused()) return false;
  const { doc, selection } = view.state;
  try {
    if (action === 'cut' || action === 'copy') {
      // Fire the same event as the shortcut. ProseMirror writes both formats
      // and owns the undoable deletion for a cut.
      return !selection.empty && view.dom.ownerDocument.execCommand(action);
    }

    const data = await readClipboard(
      action === 'pastePlain' || !!selection.$from.parent.type.spec.code
    );
    // Clipboard permission can take long enough for the user to move on.
    if (
      !focused() ||
      view.state.doc !== doc ||
      !view.state.selection.eq(selection)
    )
      return false;
    // view.pasteText always requests plain text, even for a normal menu paste.
    if (pasteMarkdown(view, data, action === 'pastePlain', linked, onPasteUrl))
      return true;
    const html = data.getData('text/html');
    if (html) return view.pasteHTML(html);
    const text =
      data.getData('text/plain') ||
      data.getData('text/mdx') ||
      data.getData('text/markdown') ||
      uriList(data);
    return !!text && view.pasteText(text);
  } catch {
    return false;
  }
}

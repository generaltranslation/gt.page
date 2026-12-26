import { closeHistory } from 'prosemirror-history';
import { Fragment, Slice, type Node } from 'prosemirror-model';
import { AllSelection, TextSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { schema } from './schema.ts';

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

export function pasteIntoTitle(
  view: Pick<EditorView, 'state' | 'dispatch'>,
  { content }: Slice
) {
  const { doc, selection } = view.state;
  const { $from, $to } = selection;
  const wholeTitle =
    selection instanceof AllSelection &&
    doc.childCount === 1 &&
    doc.child(0).type === schema.nodes.title;
  if (
    !wholeTitle &&
    ($from.parent.type !== schema.nodes.title || !$from.sameParent($to))
  )
    return false;

  // A closed paragraph would replace the title block. Insert only its inline
  // content, keeping marks and line breaks. Leave lists and images intact.
  const inline: Node[] = [];
  for (const node of content.content) {
    if (node.isInline) inline.push(node);
    else if (node.isTextblock) {
      if (!node.content.size) continue;
      if (inline.length) {
        if (wholeTitle) return false;
        inline.push(schema.nodes.hard_break.create());
      }
      for (const child of node.children) inline.push(child);
    } else return false;
  }
  if (!inline.length) return false;

  // Undo the paste separately from a just-applied Title style.
  const tr = closeHistory(view.state.tr);
  if (wholeTitle)
    tr.setSelection(TextSelection.create(doc, 1, doc.content.size - 1));
  view.dispatch(
    tr
      .replaceSelection(new Slice(Fragment.from(inline), 0, 0))
      .setMeta('paste', true)
      .setMeta('uiEvent', 'paste')
      .scrollIntoView()
  );
  return true;
}

async function readClipboard(plain: boolean) {
  const { clipboard } = navigator;
  if (plain || typeof clipboard.read !== 'function')
    return { html: false, text: await clipboard.readText() };

  const [item] = await clipboard.read();
  for (const type of ['text/html', 'text/plain']) {
    if (!item?.types.includes(type)) continue;
    const text = await (await item.getType(type)).text();
    if (text) return { html: type === 'text/html', text };
  }
}

export async function clipboardAction(
  view: EditorView,
  action: 'cut' | 'copy' | 'paste' | 'pastePlain'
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
      !data?.text ||
      !focused() ||
      view.state.doc !== doc ||
      !view.state.selection.eq(selection)
    )
      return false;
    return data.html ? view.pasteHTML(data.text) : view.pasteText(data.text);
  } catch {
    return false;
  }
}

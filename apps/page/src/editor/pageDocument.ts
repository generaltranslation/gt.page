import type { Node } from 'prosemirror-model';
import { AllSelection, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { schema, type DocumentContent } from './schema.ts';

export function isBlankPage(doc: DocumentContent) {
  const first = doc.content?.[0];
  return (
    doc.content?.length === 1 &&
    first?.type === 'paragraph' &&
    !first.content?.length
  );
}

// Browsers can leave images unpainted in a text range. ProseMirror already
// outlines direct node selections, which hide the browser selection.
export function selectedImages({ doc, selection }: EditorState) {
  if (selection.empty || !selection.visible) return DecorationSet.empty;
  const images: Decoration[] = [];
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (
      node.type === schema.nodes.image ||
      node.type === schema.nodes.google_image
    )
      images.push(
        Decoration.node(pos, pos + node.nodeSize, {
          class: 'image-in-selection',
        })
      );
  });
  return DecorationSet.create(doc, images);
}

export const selectAllEvent = 'gt.page:select-all';

// ProseMirror handles Select All inside the document. Catch the shortcut when
// focus is elsewhere in the workspace, leaving other editors and fields alone.
export function bindSelectAll(element: HTMLElement, select: () => void) {
  const doc = element.ownerDocument;
  function run(event: Event) {
    // Preview keeps the original draft mounted behind the sample.
    if (element.closest('[hidden]')) return;
    event.preventDefault();
    select();
  }
  function keydown(event: KeyboardEvent) {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.metaKey === event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      event.key.toLowerCase() !== 'a' ||
      doc.activeElement?.closest(
        'input:not([type=checkbox], [type=radio]), textarea, select[multiple], [contenteditable], dialog'
      )
    )
      return;
    run(event);
  }
  doc.addEventListener('keydown', keydown);
  // The host forwards the command over the sandbox's private port.
  doc.addEventListener(selectAllEvent, run);
  return () => {
    doc.removeEventListener('keydown', keydown);
    doc.removeEventListener(selectAllEvent, run);
  };
}

// Text input without a keypress can inherit the first block's style in the DOM.
// Use the same replacement as a keystroke after Select All.
export function replaceAllText(
  view: Pick<EditorView, 'state' | 'dispatch'>,
  event: InputEvent
) {
  if (
    !(view.state.selection instanceof AllSelection) ||
    event.inputType !== 'insertText' ||
    !event.data ||
    event.isComposing ||
    !event.cancelable
  )
    return false;
  event.preventDefault();
  view.dispatch(view.state.tr.insertText(event.data).scrollIntoView());
  return true;
}

// ProseMirror reuses immutable nodes for unchanged blocks. A weak cache per
// editor mount shares their JSON without keeping discarded blocks alive.
export function createPageFields() {
  const blocks = new WeakMap<Node, DocumentContent>();
  return (page: Node) => {
    const content = page.children.map((block) => {
      let json = blocks.get(block);
      if (!json) {
        json = block.toJSON() as DocumentContent;
        blocks.set(block, json);
      }
      return json;
    });
    return { content: { type: page.type.name, attrs: page.attrs, content } };
  };
}

import type { Node } from 'prosemirror-model';
import { Selection, TextSelection, type Command } from 'prosemirror-state';
import { schema } from './schema.ts';

// The editing surface has one selection and one undo history. Storage, export
// and the frame still receive a plain title and an ordinary body document.
export function createPage(doc: { title: string; content: unknown }) {
  const body = schema.nodeFromJSON(doc.content);
  const title = schema.nodes.title.create(
    null,
    doc.title ? schema.text(doc.title) : null
  );
  return schema.nodes.page.createChecked(null, body.content.addToStart(title));
}

export function pageFields(page: Node) {
  const content = page.content.cut(page.child(0).nodeSize);
  return {
    title: page.child(0).textContent,
    content: schema.nodes.doc.create(null, content).toJSON(),
  };
}

export function bodyStart(page: Node) {
  const start = page.resolve(page.child(0).nodeSize);
  return Selection.findFrom(start, 1, true) ?? Selection.near(start);
}

export const enterBody: Command = ({ doc, selection, tr }, dispatch) => {
  if (
    selection.$from.parent.type !== schema.nodes.title ||
    !selection.$from.sameParent(selection.$to)
  )
    return false;
  dispatch?.(tr.setSelection(bodyStart(doc)).scrollIntoView());
  return true;
};

export const backToTitle: Command = ({ doc, selection, tr }, dispatch) => {
  const end = doc.child(0).nodeSize;
  if (
    !selection.empty ||
    selection.from !== end + 1 ||
    !selection.$from.parent.isTextblock
  )
    return false;
  dispatch?.(
    tr.setSelection(TextSelection.create(doc, end - 1)).scrollIntoView()
  );
  return true;
};

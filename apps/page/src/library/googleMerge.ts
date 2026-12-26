import { Fragment, Mark, type Node } from 'prosemirror-model';
import { schema, type DocumentContent } from '../editor/schema.ts';
import { textChanges } from '../editor/textChanges.ts';

// Map surviving text back to coordinates in the common paragraph. Insertions
// live at gaps between characters, so deleting base text never deletes text
// inserted concurrently by the other writer. All offsets are UTF-16.
function align(base: string, version: Node) {
  const styles: (readonly Mark[])[] = [];
  version.forEach((run, start) => {
    styles.length += run.nodeSize;
    styles.fill(run.marks, start);
  });
  const kept: (readonly Mark[] | undefined)[] = [];
  const inserted = new Map<number, Fragment>();
  let offset = 0;
  for (const { from, to, at, end } of textChanges(base, version.textContent)) {
    for (; offset < at; offset++) kept.push(styles[offset]);
    kept.length = to;
    if (at !== end) inserted.set(from, version.content.cut(at, end));
    offset = end;
  }
  for (; offset < styles.length; offset++) kept.push(styles[offset]);
  return { kept, inserted };
}

// Only apply local formatting changes. Keep the other writer's formatting
// on retained characters, including marks this editor didn't change.
function mergeMarks(
  original: readonly Mark[],
  local: readonly Mark[],
  remote: readonly Mark[]
) {
  if (Mark.sameSet(original, local)) return remote;
  if (Mark.sameSet(original, remote)) return local;
  let result = remote;
  for (const mark of original)
    if (!mark.isInSet(local)) result = mark.removeFromSet(result);
  for (const mark of local)
    if (!mark.isInSet(original)) result = mark.addToSet(result);
  return result;
}

function mergeParagraph(
  original: Node,
  local: Node,
  remote: Node,
  previous?: Node
) {
  for (const paragraph of [original, local, remote]) {
    for (let i = 0; i < paragraph.childCount; i++) {
      const child = paragraph.child(i);
      if (
        !child.isText ||
        child.marks.some((m) => m.type.name.startsWith('google_'))
      )
        return;
    }
  }
  const text = original.textContent;
  const mine = align(text, local);
  const theirs = align(text, remote);
  // Two rewrites can share stray letters with the original. Interleaving
  // the matching fragments would invent a third word. Ask Docs to transform
  // the actual operations against its revision history in that case.
  if (mine.inserted.size && theirs.inserted.size) {
    for (let i = 0; i < text.length; i++) {
      if (!mine.kept[i] && !theirs.kept[i]) return 'target';
    }
  }
  const result: Node[] = [];
  let continuations: Set<number> | undefined;
  function insert(at: number) {
    const a = theirs.inserted.get(at);
    const b = mine.inserted.get(at);
    if (a && b && !a.eq(b)) {
      // If our first batch landed on the left, keep subsequent keystrokes
      // beside it. Otherwise new writers at the same gap follow Google.
      if (previous?.isTextblock)
        continuations ??= new Set(
          textChanges(previous.textContent, text)
            .filter((e) => e.end > e.at)
            .map((e) => e.end)
        );
      const ordered = continuations?.has(at) ? [b, a] : [a, b];
      for (const fragment of ordered)
        fragment.forEach((node) => result.push(node));
    } else (a ?? b)?.forEach((node) => result.push(node));
  }
  original.forEach((run, start) => {
    const end = start + run.nodeSize;
    for (let i = start; i < end;) {
      insert(i);
      const a = mine.kept[i],
        b = theirs.kept[i];
      let j = i + 1;
      while (
        j < end &&
        mine.kept[j] === a &&
        theirs.kept[j] === b &&
        !mine.inserted.has(j) &&
        !theirs.inserted.has(j)
      )
        j++;
      if (a && b)
        result.push(schema.text(text.slice(i, j), mergeMarks(run.marks, a, b)));
      i = j;
    }
  });
  insert(text.length);
  return remote.copy(Fragment.fromArray(result));
}

// The index map for the final write always comes from the incoming document.
// Recurse through lists and tables only while every container still matches.
function mergeNode(
  base: Node,
  local: Node,
  remote: Node,
  uncertain: boolean,
  previous?: Node
): Node | 'target' | undefined {
  if (local.eq(base) || local.eq(remote)) return remote;
  if (!local.sameMarkup(base) || !remote.sameMarkup(base)) return;
  if (remote.eq(base)) return local;
  if (base.isTextblock) {
    // A lost response could mean Google already incorporated this insertion.
    // Never guess and send it twice when both versions changed the same text.
    if (uncertain) return;
    return mergeParagraph(base, local, remote, previous);
  }
  if (
    base.childCount !== remote.childCount ||
    base.childCount !== local.childCount
  )
    return;
  const children: Node[] = [];
  for (let i = 0; i < base.childCount; i++) {
    const merged = mergeNode(
      base.child(i),
      local.child(i),
      remote.child(i),
      uncertain,
      previous?.childCount === base.childCount ? previous.child(i) : undefined
    );
    if (!merged || merged === 'target') return merged;
    children.push(merged);
  }
  return remote.copy(Fragment.fromArray(children));
}

export function mergeGoogleContent(
  base: DocumentContent,
  local: DocumentContent,
  remote: DocumentContent,
  uncertain = false,
  previous?: DocumentContent
): DocumentContent | 'target' | undefined {
  const merged = mergeNode(
    schema.nodeFromJSON(base),
    schema.nodeFromJSON(local),
    schema.nodeFromJSON(remote),
    uncertain,
    previous && schema.nodeFromJSON(previous)
  );
  return merged === 'target' ? merged : merged?.toJSON();
}

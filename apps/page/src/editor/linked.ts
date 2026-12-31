import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
} from 'prosemirror-state';
import { history, undoNoScroll } from 'prosemirror-history';
import { Fragment, type Node } from 'prosemirror-model';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { schema, type DocumentContent } from './schema.ts';
import { textChanges } from './textChanges.ts';

export const externalChange = 'gt.page:external';
const recent = new PluginKey<DecorationSet>('incoming-edits');

export type CommentSelection = { quote: string; from: number; to: number };
export type CommentQuote = { id: string; quote: string };

export function isCommentShortcut(event: KeyboardEvent) {
  return (
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.repeat &&
    event.metaKey !== event.ctrlKey &&
    event.altKey &&
    !event.shiftKey &&
    !(event.ctrlKey && event.getModifierState('AltGraph')) &&
    // On Mac, Option+M can produce µ instead of the letter m.
    (event.key.toLowerCase() === 'm' || event.code === 'KeyM')
  );
}

// Never join words on opposite sides of an image or smart chip.
function leafText(node: Node) {
  return node.type.name === 'hard_break' ? '\n' : '\uFFFC';
}

export function commentSelection({
  doc,
  selection,
}: EditorState): CommentSelection | undefined {
  const { from, to } = selection;
  if (from === to) return;
  const quote = doc.textBetween(from, to, '\n', leafText);
  if (quote.trim() && !quote.includes('\uFFFC')) return { quote, from, to };
}

function commentIndex(doc: Node) {
  const native = new Set<string>();
  const blocks: { start: number; pos: number }[] = [];
  let text = '';
  doc.descendants((node, pos) => {
    for (const mark of node.marks)
      if (mark.type.name === 'google_comment') native.add(mark.attrs.id);
    if (node.isTextblock || (node.isLeaf && node.isBlock)) {
      if (blocks.length) text += '\n';
      blocks.push({ start: text.length, pos: pos + 1 });
    }
    if (node.isLeaf) text += node.text ?? leafText(node);
  });
  // In a textblock, ProseMirror and JavaScript count the same UTF-16 units.
  function position(index: number) {
    const block = blocks.findLast((b) => b.start <= index)!;
    return block.pos + index - block.start;
  }
  return { text, native, position };
}

function uniqueMatch(text: string, quote: string) {
  if (!quote.trim() || quote.includes('\uFFFC')) return;
  const first = text.indexOf(quote);
  if (first !== -1 && text.indexOf(quote, first + 1) === -1) return first;
}

// Drive can supply a quote without a Docs range. Require exactly one match
// across all tabs, counting overlapping occurrences as ambiguous too.
export function commentTargets(
  tabs: readonly { id: string; content: DocumentContent }[],
  threads: readonly (CommentQuote & { resolved: boolean })[]
) {
  const targets = new Map<string, string>();
  if (!threads.length) return targets;
  const starts: { start: number; id: string }[] = [];
  let text = '';
  for (const { id, content } of tabs) {
    const index = commentIndex(schema.nodeFromJSON(content));
    for (const native of index.native) targets.set(native, id);
    starts.push({ start: text.length, id });
    text += index.text + '\uFFFC';
  }
  for (const { id, quote, resolved } of threads) {
    if (targets.has(id) || resolved) continue;
    const match = uniqueMatch(text, quote);
    if (match !== undefined)
      targets.set(id, starts.findLast((tab) => tab.start <= match)!.id);
  }
  return targets;
}

function quoteMarks(doc: Node, quotes: readonly CommentQuote[]) {
  if (!quotes.length) return DecorationSet.empty;
  const { text, native, position } = commentIndex(doc);
  const marks: Decoration[] = [];
  for (const { id, quote } of quotes) {
    if (native.has(id)) continue;
    const start = uniqueMatch(text, quote);
    if (start === undefined) continue;
    marks.push(
      Decoration.inline(position(start), position(start + quote.length), {
        class: 'google-comment',
        'data-comment': id,
      })
    );
  }
  return DecorationSet.create(doc, marks);
}

// Keep Drive quotes out of document content and recheck uniqueness if an
// edit moves or repeats one. The host supplies open threads for this tab.
type Highlights = { quotes: readonly CommentQuote[]; marks: DecorationSet };
export const commentQuotes = new PluginKey<Highlights>('comment-quotes');

export function commentHighlights() {
  return new Plugin<Highlights>({
    key: commentQuotes,
    state: {
      init: () => ({ quotes: [], marks: DecorationSet.empty }),
      apply(tr, old) {
        const incoming: readonly CommentQuote[] | undefined =
          tr.getMeta(commentQuotes);
        if (!tr.docChanged && !incoming) return old;
        const quotes = incoming ?? old.quotes;
        return { quotes, marks: quoteMarks(tr.doc, quotes) };
      },
    },
    props: { decorations: (state) => commentQuotes.getState(state)?.marks },
  });
}

// Decorations disappear on a timer or the first local edit. They never enter
// the schema, grading projection, clipboard, undo history or outgoing changes.
export function incomingHighlights() {
  return new Plugin<DecorationSet>({
    key: recent,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, old) {
        const marks: DecorationSet | undefined = tr.getMeta(recent);
        return marks ?? (tr.docChanged ? DecorationSet.empty : old);
      },
    },
    props: { decorations: (state) => recent.getState(state) },
    view() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      return {
        update(view, prev) {
          const marks = recent.getState(view.state);
          if (marks === recent.getState(prev)) return;
          clearTimeout(timer);
          if (marks !== DecorationSet.empty)
            timer = setTimeout(
              () =>
                view.dispatch(
                  view.state.tr.setMeta(recent, DecorationSet.empty)
                ),
              3500
            );
        },
        destroy() {
          clearTimeout(timer);
        },
      };
    },
  });
}

export const undoHistory = history();

// Discarded edits can't come back. Undoing a discarded deletion would insert
// the text again beside the restored original. State fields only start over
// when their plugin is removed and added again.
export function clearHistory(state: EditorState) {
  const { plugins } = state;
  return state
    .reconfigure({ plugins: plugins.filter((p) => p !== undoHistory) })
    .reconfigure({ plugins });
}

// Joining adjacent text runs after removing marks keeps inline objects and
// hard breaks significant even when their surrounding text hasn't changed.
function withoutMarks(block: Node) {
  return Fragment.fromArray(block.children.map((child) => child.mark([])));
}

type Insertion = { block: Node; from: number; to: number };

// Inspect the inverse of the last typed insertion without dispatching it.
// Acknowledgements may already have moved it through earlier remote edits.
function lastInsertion(state: EditorState): Insertion | null {
  let range: Insertion | null = null;
  undoNoScroll(state, (tr) => {
    tr.mapping.maps[0]?.forEach((from, to, start, end) => {
      if (from === to || start !== end) return;
      const $from = state.doc.resolve(from);
      if (!$from.sameParent(state.doc.resolve(to))) return;
      range = {
        block: $from.parent,
        from: $from.parentOffset,
        to: to - $from.start(),
      };
    });
  });
  return range;
}

// Shared prefixes can split a simultaneous insertion across several edits
// inside the local undo range. Keep it before that range when the resulting
// text is identical, so undo removes only the local author's characters.
function alignInsertions(
  edits: ReturnType<typeof textChanges>,
  before: string,
  after: string,
  { from, to }: Insertion
) {
  const first = edits.findIndex((edit) => edit.from >= from);
  if (first < 0 || (edits[first - 1]?.to ?? 0) > from) return;
  let i = first;
  while (i < edits.length && edits[i]!.from <= to) {
    if (edits[i]!.from !== edits[i]!.to) return;
    i++;
  }
  if (i === first) return;
  const left = edits[first]!;
  const right = edits[i - 1]!;
  const at = left.at - (left.from - from);
  const end = right.end - (right.from - from);
  if (after.slice(end, right.end) === before.slice(from, right.from))
    edits.splice(first, i - first, { from, to: from, at, end });
}

// Replace only the changed span. ProseMirror maps selections and local undo
// steps through it. Repeated text can make the matching prefix/suffix overlap.
export function externalUpdate(
  state: EditorState,
  next: Node,
  highlight = false
) {
  const before = state.doc.content;
  const after = next.content;
  const start = before.findDiffStart(after);
  if (start === null) return;
  const end = before.findDiffEnd(after)!;
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const to = end.b + overlap;
  const marks: Decoration[] = [];
  function mark(from: number, end: number) {
    if (highlight && end > from)
      marks.push(Decoration.inline(from, end, { class: 'google-incoming' }));
  }
  let tr = state.tr;
  let cursor: number | undefined;
  let local: Insertion | null | undefined;
  let replaced = before.childCount !== after.childCount;
  if (!replaced) {
    // A single span across multiple incoming edits would replace the text
    // between them, including the writer's cursor and local undo steps.
    function update(prior: Node, block: Node, pos: number) {
      if (prior.eq(block)) return;
      if (
        !prior.sameMarkup(block) ||
        (!block.isTextblock && prior.childCount !== block.childCount)
      ) {
        replaced = true;
        tr.replaceWith(pos, pos + prior.nodeSize, block);
        if (prior.textContent !== block.textContent)
          mark(pos + 1, pos + 1 + block.content.size);
        return;
      }
      if (!block.isTextblock) {
        block.forEach((child, offset, index) =>
          update(prior.child(index), child, pos + 1 + offset)
        );
        return;
      }
      // Apply disjoint edits from the end so every old position remains
      // valid. Highlight in final coordinates, excluding the text between.
      const oldText = prior.textBetween(0, prior.content.size, '', leafText);
      const newText = block.textBetween(0, block.content.size, '', leafText);
      if (oldText !== newText) {
        const edits = textChanges(oldText, newText);
        // Consult history at most once, only when the boundary is ambiguous.
        if (
          edits.some(
            ({ from, to, end }) =>
              from === to && from > 0 && oldText[from - 1] === newText[end - 1]
          )
        ) {
          if (local === undefined) local = lastInsertion(state);
          if (local?.block === prior)
            alignInsertions(edits, oldText, newText, local);
        }
        for (const { from, to, at, end } of edits.toReversed()) {
          // A collaborator can land immediately to the right of the text
          // we just typed. Keep the caret on our side of that boundary.
          if (
            from === to &&
            state.selection.empty &&
            state.selection.$head.parent === prior &&
            state.selection.$head.parentOffset === from
          ) {
            if (local === undefined) local = lastInsertion(state);
            if (local?.block === prior && local.to === from)
              cursor = pos + 1 + at;
          }
          tr.replace(pos + 1 + from, pos + 1 + to, block.slice(at, end));
          mark(pos + 1 + at, pos + 1 + end);
        }
        replaced = true;
        prior = tr.doc.nodeAt(pos)!;
        if (prior.eq(block)) return;
      }
      const from = prior.content.findDiffStart(block.content)!;
      const end = prior.content.findDiffEnd(block.content)!;
      const overlap = Math.max(0, from - Math.min(end.a, end.b));
      // Google may return explicit styles for the text we just saved.
      // Mark steps leave the cursor and local undo positions intact.
      if (
        prior.nodeSize === block.nodeSize &&
        withoutMarks(prior).eq(withoutMarks(block))
      ) {
        const start = pos + 1 + from;
        tr.removeMark(start, pos + 1 + end.a + overlap);
        block.content.cut(from, end.b + overlap).forEach((run, offset) => {
          for (const mark of run.marks)
            tr.addMark(start + offset, start + offset + run.nodeSize, mark);
        });
        return;
      }
      replaced = true;
      tr.replace(
        pos + 1 + from,
        pos + 1 + end.a + overlap,
        block.slice(from, end.b + overlap)
      );
    }
    after.forEach((block, pos, index) =>
      update(before.child(index), block, pos)
    );
  } else {
    tr.replace(start, end.a + overlap, next.slice(start, to));
    if (state.doc.textContent !== next.textContent) mark(start, to);
  }
  if (!tr.doc.eq(next)) tr = state.tr.replaceWith(0, before.size, after);
  else {
    if (cursor !== undefined)
      tr.setSelection(TextSelection.create(tr.doc, cursor));
    if ((!replaced || cursor !== undefined) && state.storedMarks)
      tr.setStoredMarks(state.storedMarks);
  }
  if (marks.length) tr.setMeta(recent, DecorationSet.create(tr.doc, marks));
  return tr.setMeta(externalChange, true).setMeta('addToHistory', false);
}

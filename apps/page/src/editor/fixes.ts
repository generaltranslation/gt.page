import type { Node } from 'prosemirror-model';
import { closeHistory } from 'prosemirror-history';
import { TextSelection, EditorState } from 'prosemirror-state';
import type { Finding, Settings } from '../grading/document.ts';
import { blockFormat } from '../grading/fences.ts';
import { checkTypes } from '../grading/checks.ts';
import { locale, userMessage } from './locale.ts';
import { writingErrors } from './errors.ts';
import { textChanges } from './textChanges.ts';
import { fixEdit, fixLimits } from './fixLimits.ts';

export type FixIssue = {
  id: number;
  type: string;
  text: string;
  before: string;
  after: string;
  sentenceKey?: number;
  review?: Draft & { problems: string[]; copiesContext?: true };
};

type Draft = { replacement: string; original?: string };

type Rewrite = Draft | { replacement: null };
export type FixResult = {
  id: number;
  replacement: string | null;
  original?: string;
  approved?: boolean;
  declined?: true;
};
export type SuggestFixes = (
  issues: FixIssue[],
  signal: AbortSignal,
  config: string
) => Promise<FixResult[]>;

type Passage = Omit<FixIssue, 'id' | 'review'>;
type Fix =
  | { manual: true }
  | { queued: true }
  | {
      pending: true;
      waiting?: boolean;
      reviewing?: boolean;
      // Only a local lookup is running. Without a match the fix stays manual.
      saved?: true;
    }
  | { error: string }
  | Rewrite;

const types = new Set<string>(checkTypes);

function protectedNode(node: Node) {
  return (
    !node.isText ||
    node.marks.some(
      (mark) => mark.type.name === 'code' || mark.type.name === 'mdx_inline'
    )
  );
}

// A length limit or inline code can cut the shared excerpt short. Detect
// changes in the rest of the sentence locally without sending it to ChatGPT.
type Sentence = { from: number; to: number; hash: number };
const sentences = new WeakMap<
  Node,
  { parts: Intl.Segments; last?: Sentence }
>();
let segmenter: Intl.Segmenter | undefined;

function sentenceKey(
  parent: Node,
  offset: number,
  range: { from: number; to: number }
) {
  if (range.from === 0 && range.to === parent.content.size) return;
  let block = sentences.get(parent);
  if (!block) {
    segmenter ??= new Intl.Segmenter(locale, { granularity: 'sentence' });
    let text = '';
    parent.forEach((node) => {
      text += protectedNode(node) ? '\uFFFC'.repeat(node.nodeSize) : node.text!;
    });
    block = { parts: segmenter.segment(text) };
    sentences.set(parent, block);
  }
  // Findings arrive in document order. Scan even a very long sentence once.
  let sentence = block.last;
  if (!sentence || offset < sentence.from || offset >= sentence.to) {
    const part = block.parts.containing(offset);
    if (!part) return;
    const text = part.segment.trimEnd();
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++)
      hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    sentence = { from: part.index, to: part.index + text.length, hash };
    block.last = sentence;
  }
  if (sentence.from < range.from || sentence.to > range.to)
    return sentence.hash;
}

// A projection may cross inline syntax or cover part of a serialized data
// block. Only offer plain-text edits to contiguous prose. Context stops at
// code, embedded objects and nearby sentence boundaries.
export function fixPassage(
  doc: Node,
  { type, from, to, text }: Finding
): Passage | undefined {
  if (
    !types.has(type) ||
    !text.trim() ||
    text.length > fixLimits.text ||
    to - from !== text.length ||
    from < 1 ||
    to > doc.content.size
  )
    return;
  const start = doc.resolve(from);
  const parent = start.parent;
  if (
    !parent.isTextblock ||
    parent.type.spec.code ||
    blockFormat(parent) ||
    !start.sameParent(doc.resolve(to))
  )
    return;
  const left = start.parentOffset;
  const right = left + text.length;
  const context = type.startsWith('difficulty.') ? 0 : fixLimits.context;
  const range = {
    from: Math.max(0, left - context),
    to: Math.min(parent.content.size, right + context),
    protected: false,
  };
  parent.nodesBetween(range.from, range.to, (node, pos) => {
    if (protectedNode(node)) {
      const end = pos + node.nodeSize;
      if (end <= left) range.from = end;
      else if (pos >= right) range.to = Math.min(pos, range.to);
      else range.protected = true;
    }
    return false;
  });
  if (range.protected || parent.textBetween(left, right) !== text) return;
  const before = parent
    .textBetween(range.from, left)
    .replace(/^.*[.!?]\s+/su, '')
    .replace(/^[\uDC00-\uDFFF]/u, '');
  const after = parent
    .textBetween(right, range.to)
    .replace(/([.!?])\s+.*$/su, '$1')
    .replace(/[\uD800-\uDBFF]$/u, '');
  const key = context ? sentenceKey(parent, left, range) : undefined;
  return {
    type,
    text,
    before,
    after,
    ...(key !== undefined && { sentenceKey: key }),
  };
}

// Never apply a model-supplied range. Recheck the local range and its context,
// then preserve the formatting of unchanged words in one undoable transaction.
function previewFix(
  state: EditorState,
  issue: Finding,
  passage: Passage,
  replacement: string,
  text = issue.text
) {
  const current = fixPassage(state.doc, issue);
  if (
    !current ||
    current.before !== passage.before ||
    current.after !== passage.after ||
    current.sentenceKey !== passage.sentenceKey ||
    current.text !== passage.text ||
    current.type !== passage.type ||
    replacement === text ||
    replacement.length > fixLimits.text ||
    /[\r\n]/.test(replacement)
  )
    return;
  const edit = fixEdit(current, replacement, text);
  if (!edit) return;
  const from = issue.from + edit.from;
  const to = issue.from + edit.to;
  const tr = closeHistory(state.tr);
  if (!replacement) {
    tr.delete(from, to);
  } else {
    for (const change of textChanges(text, replacement).reverse()) {
      tr.insertText(
        replacement.slice(change.at, change.end),
        from + change.from,
        from + change.to
      );
    }
  }
  tr.setSelection(
    TextSelection.create(tr.doc, tr.mapping.map(to))
  ).scrollIntoView();
  return { tr, copiesContext: edit.copiesContext };
}

export function fixTransaction(
  state: EditorState,
  issue: Finding,
  passage: Passage,
  replacement: string,
  original?: string
) {
  const preview = previewFix(state, issue, passage, replacement, original);
  if (preview && !preview.copiesContext) return preview.tr;
}

export type FixCard = {
  passage: Passage;
  fix: Fix;
  retry: () => void;
};

// Keep recent approvals in memory for Undo and document switches. Only the
// desktop host can restore previous sessions or persist a final decision.
export function fixSession(suggest: SuggestFixes, lookup?: SuggestFixes) {
  const cache = new Map<string, Draft>();
  return (publish: (cards: Map<Finding, FixCard>) => void) =>
    createFixQueue(suggest, publish, cache, lookup);
}

type Group = {
  passage: Passage;
  matches: Finding[];
  manual: boolean;
  // The status belongs to the whole fix, including local checks between requests.
  progress?: 'drafting' | 'reviewing';
};
type Candidate = { draft: Draft; seen: Set<string>; approved: boolean };

// Local reports can arrive several times per edit. Only changes to the document
// restart the typing delay. Count billable runs, not keystrokes or revisions.
const openingDelay = 900;
const typingDelay = 2_000;
const minimumInterval = 5_000;
const maximumInterval = 15_000;
const resetAfter = 30_000;

function sameContext(before: Group, after: Group, oldDoc: Node, doc: Node) {
  return after.matches.every((issue, i) => {
    const prior = before.matches[i];
    if (!prior) return false;
    const a = oldDoc.resolve(prior.from);
    const b = doc.resolve(issue.from);
    return a.parent === b.parent && a.parentOffset === b.parentOffset;
  });
}

// Each queue belongs to one editor, account and model. Drafts never reach
// the display map or session cache. Only an exact approval can promote one.
function createFixQueue(
  suggest: SuggestFixes,
  publish: (cards: Map<Finding, FixCard>) => void,
  cache: Map<string, Draft>,
  lookup?: SuggestFixes
) {
  let requested = new Map<string, Group>();
  let targets = new Map<Finding, string>();
  let context:
    | { state: EditorState; settings: Settings; config: string }
    | undefined;
  const unread = new Set<string>();
  // A click authorizes one passage through its review rounds, never the
  // rest of the document. Keep additional clicks in request order.
  const explicit = new Set<string>();
  let reading: AbortController | undefined;
  const drafts = new Map<string, Candidate>();
  const completed = new Map<string, Fix>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: { controller: AbortController; keys: string[] } | undefined;
  let paused = false;
  let lastWasReview = false;
  let sentAt = -Infinity;
  let sentSinceEdit = false;
  let interval = 0;
  let nextAt = 0;

  function automaticDelay(edited: boolean) {
    const now = Date.now();
    if (edited) {
      // Editing a recently submitted passage can supersede a paid request
      // even when we abort it. Slow typists should not pay per character.
      if (now - sentAt >= resetAfter) interval = 0;
      else if (sentSinceEdit)
        interval = Math.min(maximumInterval, interval * 2 || minimumInterval);
      sentSinceEdit = false;
      nextAt = Math.max(now + typingDelay, sentAt + interval);
    }
    return Math.max(openingDelay, nextAt - now);
  }

  function status(key: string, { manual, progress }: Group): Fix {
    const done = completed.get(key);
    if (done) return done;
    if (explicit.has(key)) {
      if (!progress) return { queued: true };
    } else if (manual && !unread.has(key)) return { manual: true };
    return {
      pending: true,
      waiting: !progress,
      ...(manual && !explicit.has(key) && { saved: true as const }),
      reviewing: progress === 'reviewing',
    };
  }

  function display() {
    const cards = new Map<Finding, FixCard>();
    for (const [issue, key] of targets) {
      const group = requested.get(key)!;
      const fix = status(key, group);
      cards.set(issue, {
        passage: group.passage,
        fix,
        retry() {
          if (paused || targets.get(issue) !== key || explicit.has(key)) return;
          const current = status(key, requested.get(key)!);
          if (!('manual' in current || 'error' in current)) return;
          completed.delete(key);
          explicit.add(key);
          display();
          void run();
        },
      });
    }
    publish(cards);
  }

  function schedule(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      void run();
    }, delay);
  }

  function finish(key: string, fix: Rewrite = { replacement: null }) {
    explicit.delete(key);
    drafts.delete(key);
    if (fix.replacement !== null) {
      cache.set(key, fix);
      if (cache.size > 128) cache.delete(cache.keys().next().value!);
    }
    completed.set(key, fix);
  }

  // No revision limit. Remember the actual edit so a cycle of previously
  // rejected drafts cannot repeatedly spend the user's plan allowance.
  function stage(key: string, draft: Draft, approved = false) {
    const seen = drafts.get(key)?.seen ?? new Set<string>();
    const passage = requested.get(key)!.passage;
    const change = JSON.stringify([
      draft.original ?? passage.text,
      draft.replacement,
    ]);
    if (!approved && seen.has(change)) return finish(key);
    seen.add(change);
    // Put revisions at the back so other issues can make progress.
    drafts.delete(key);
    drafts.set(key, { draft, seen, approved });
  }

  function nextBatch(review: boolean, localOnly = false) {
    const keys: string[] = [];
    for (const key of review ? drafts.keys() : requested.keys()) {
      if (!localOnly && requested.get(key)!.manual) continue;
      if (localOnly && !drafts.get(key)?.approved) continue;
      if (!completed.has(key) && drafts.has(key) === review) keys.push(key);
      if (!localOnly && keys.length === fixLimits.batch) break;
    }
    return keys;
  }

  function accept(
    key: string,
    issue: FixIssue,
    result: FixResult,
    current: boolean
  ) {
    const { replacement, original, approved } = result;
    if (replacement === null) return finish(key);
    const draft = { replacement, ...(original && { original }) };
    if (!approved) return stage(key, draft);
    const checked = issue.review;
    if (
      !checked ||
      checked.copiesContext ||
      checked.problems.length ||
      checked.replacement !== replacement ||
      checked.original !== original
    )
      return finish(key);
    // On a concurrent edit recheck every occurrence in the new document.
    if (current) finish(key, draft);
    else stage(key, draft, true);
  }

  // Read each newly reported passage once, before the typing delay expires
  // if possible. More reports can arrive while the host unlocks the cache.
  async function restore() {
    if (!lookup || reading || !unread.size) return;
    reading = new AbortController();
    const { signal } = reading;
    while (unread.size && !paused) {
      const keys: string[] = [];
      for (const key of unread) {
        keys.push(key);
        if (keys.length === fixLimits.lookup) break;
      }
      const batch = keys.map((key, id) => ({
        id,
        ...requested.get(key)!.passage,
      }));
      const results = await lookup(batch, signal, context!.config).catch(
        () => []
      );
      if (signal.aborted) return;
      for (const key of keys) unread.delete(key);
      for (const { id, approved, replacement, original } of results) {
        const key = keys[id];
        if (!key || !requested.has(key) || drafts.has(key)) continue;
        // A concurrent network error may have temporarily marked the whole
        // queue failed. It doesn't invalidate a local result.
        const prior = completed.get(key);
        if (prior && !('error' in prior)) continue;
        if (replacement === null) finish(key);
        else if (approved === true) {
          completed.delete(key);
          stage(key, { replacement, ...(original && { original }) }, true);
        }
      }
    }
    reading = undefined;
    if (!paused) {
      display();
      if (drafts.size) void run(true);
      void run();
    }
  }

  async function run(localOnly = false) {
    const selected = localOnly ? undefined : explicit.values().next().value;
    const blocked = () =>
      paused || (!localOnly && (!!reading || (!selected && !!timer)));
    if (blocked() || active || !context) return;
    const snapshot = context;
    let reviewing = selected
      ? drafts.has(selected)
      : localOnly || !lastWasReview;
    let keys = selected ? [selected] : nextBatch(reviewing, localOnly);
    if (!keys.length && !localOnly) {
      reviewing = !reviewing;
      keys = nextBatch(reviewing);
    }
    if (!keys.length) return;
    const controller = new AbortController();
    active = { controller, keys };
    const { signal } = controller;
    try {
      const grade = reviewing
        ? (await import('./fixReview.ts')).reviewProblems
        : undefined;
      const batch: { key: string; issue: FixIssue }[] = [];
      let started = performance.now();
      for (const key of keys) {
        signal.throwIfAborted();
        if (blocked() || context !== snapshot) return;
        const group = requested.get(key)!;
        const issue: FixIssue = { id: batch.length, ...group.passage };
        if (grade) {
          const { draft, approved } = drafts.get(key)!;
          const problems = new Set<string>();
          let copiesContext = false;
          for (const match of group.matches) {
            // Repetitions can span many paragraphs. Yield to typing and
            // cancellation rather than checking them all in one frame.
            if (
              typeof window !== 'undefined' &&
              performance.now() - started > 12
            ) {
              await new Promise<void>((resume) => setTimeout(resume, 0));
              signal.throwIfAborted();
              if (blocked() || context !== snapshot) return;
              started = performance.now();
            }
            const preview = previewFix(
              snapshot.state,
              match,
              group.passage,
              draft.replacement,
              draft.original
            );
            const result =
              preview && grade(preview.tr, match, snapshot.settings);
            if (!result) {
              finish(key);
              break;
            }
            copiesContext = preview.copiesContext;
            for (const type of result) problems.add(type);
          }
          if (completed.has(key)) continue;
          if (approved && !problems.size && !copiesContext) {
            finish(key, draft);
            continue;
          }
          if (localOnly) continue;
          issue.review = {
            ...draft,
            problems: [...problems],
            ...(copiesContext && { copiesContext }),
          };
        }
        batch.push({ key, issue });
      }
      if (localOnly || !batch.length) return;
      lastWasReview = reviewing;
      active.keys = batch.map(({ key }) => key);
      for (const key of active.keys)
        requested.get(key)!.progress = reviewing ? 'reviewing' : 'drafting';
      sentAt = Date.now();
      sentSinceEdit = true;
      display();
      const results = await suggest(
        batch.map(({ issue }) => issue),
        signal,
        snapshot.config
      );
      signal.throwIfAborted();
      for (const { key, issue } of batch) {
        if (!requested.has(key)) continue;
        const result = results.find((item) => item.id === issue.id);
        if (result) accept(key, issue, result, context === snapshot);
        else {
          explicit.delete(key);
          completed.set(key, { error: writingErrors.fix });
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      // Avoid sending more requests after a rate limit or network failure.
      const message = userMessage(error, writingErrors.fix);
      for (const [key, group] of requested) {
        if (group.manual && !explicit.has(key)) continue;
        if (drafts.get(key)?.approved && !keys.includes(key)) continue;
        explicit.delete(key);
        if (!completed.has(key)) completed.set(key, { error: message });
      }
    } finally {
      if (!signal.aborted) {
        active = undefined;
        if (!paused) {
          display();
          // A cache lookup can finish while a paid request is in flight.
          if (!localOnly && drafts.size) void run(true);
          void run();
        }
      }
    }
  }

  function stop() {
    clearTimeout(timer);
    timer = undefined;
    reading?.abort();
    reading = undefined;
    active?.controller.abort();
    active = undefined;
  }

  return {
    pause() {
      paused = true;
      clearTimeout(timer);
      timer = undefined;
    },
    update(doc: Node, issues: Finding[], settings: Settings) {
      paused = false;
      const previous = requested;
      const prior = context?.state.doc;
      const config = JSON.stringify([
        [settings.target.hard, settings.target.veryHard],
        checkTypes.filter((type) => settings.disabled.includes(type)),
      ]);
      context = { state: EditorState.create({ doc }), settings, config };
      requested = new Map();
      targets = new Map();
      for (const issue of issues) {
        const passage = fixPassage(doc, issue);
        if (!passage) continue;
        const key = config + JSON.stringify(passage);
        targets.set(issue, key);
        const group = requested.get(key);
        if (group) group.matches.push(issue);
        else
          requested.set(key, {
            passage,
            matches: [issue],
            manual: previous.get(key)?.manual ?? false,
            progress: completed.has(key)
              ? undefined
              : previous.get(key)?.progress,
          });
      }
      // Count occurrences before grouping identical passages. A novel can
      // also arrive in partial reports, so guard on document size as well.
      // Keep this decision on the passage as other comments are dismissed.
      if (
        doc.content.size >= fixLimits.manualAtSize ||
        targets.size >= fixLimits.manualAtIssues
      ) {
        for (const group of requested.values()) group.manual = true;
      }
      for (const key of explicit) {
        if (!requested.has(key)) explicit.delete(key);
      }
      if (
        active &&
        !active.keys.some((key) => {
          const group = requested.get(key);
          return group && (!group.manual || explicit.has(key));
        })
      )
        stop();
      for (const key of unread) {
        if (!requested.has(key)) unread.delete(key);
      }
      for (const key of drafts.keys()) {
        if (!requested.has(key)) drafts.delete(key);
      }
      for (const [key, fix] of completed) {
        const group = requested.get(key);
        if (!group) completed.delete(key);
        else if (
          'replacement' in fix &&
          fix.replacement !== null &&
          prior &&
          !sameContext(previous.get(key)!, group, prior, doc)
        ) {
          completed.delete(key);
          stage(key, fix, true);
        }
      }
      for (const key of requested.keys()) {
        if (completed.has(key) || drafts.has(key)) continue;
        const saved = cache.get(key);
        if (saved) stage(key, saved, true);
        else if (lookup && !previous.has(key)) unread.add(key);
      }
      display();
      schedule(automaticDelay(!!prior && prior !== doc));
      void restore();
      // Cached approvals still need a local recheck in their new context.
      // They can return immediately without bypassing the network delay.
      if (drafts.size) void run(true);
      // Dismissing the previous request can free a slot during an edit.
      if (explicit.size) void run();
    },
    stop() {
      paused = true;
      stop();
    },
  };
}

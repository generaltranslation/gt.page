import type { Node } from 'prosemirror-model';
import type {
  ExternalMatch,
  Finding,
  Report,
  RuleInfo,
  RuleMatch,
  RuleRunner,
  Settings,
  Snapshot,
} from './document.ts';
import type { ReadabilityResult } from 'gt-grader';
import { blockFormat } from './fences.ts';
import type { DataBlock, ValueRange } from './values.ts';

// Grader plugins and editor rules report UTF-16 ranges in projected text.
// Sorting lets us map overlapping and repeated findings in one pass.
export function mapFindings(
  { text, runs }: Snapshot,
  issues: readonly RuleMatch[]
): Finding[] {
  let cursor = 0;
  return issues.map(({ start, end, type }) => {
    while (cursor + 1 < runs.length && runs[cursor + 1]!.start <= start)
      cursor++;
    const run = runs[cursor]!;
    // A finding can continue past a skipped tag. Map its last character.
    let last = cursor;
    while (last + 1 < runs.length && runs[last + 1]!.start < end) last++;
    const tail = runs[last]!;
    return {
      type,
      from: run.pos + start - run.start,
      to: tail.pos + end - tail.start,
      text: text.slice(start, end),
    };
  });
}

// An external check can return an entire passage crossing paragraphs,
// skipped tags or code. Keep one note for the passage but only decorate
// characters the check could actually read. Offsets use UTF-16 throughout.
export function externalFindings(
  { text, runs, opaque }: Snapshot,
  rule: RuleInfo,
  matches: ExternalMatch[]
) {
  const findings: Finding[] = [];
  let run = 0;
  let hidden = 0;
  for (const { start, end, type, advice } of matches.toSorted(
    (a, b) => a.start - b.start
  )) {
    if (
      type !== rule.id ||
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      start >= end ||
      end > text.length ||
      (text.codePointAt(start - 1) ?? 0) > 0xffff ||
      (text.codePointAt(end - 1) ?? 0) > 0xffff
    )
      continue;
    while (runs[run + 1] && runs[run + 1]!.start <= start) run++;
    while (opaque[hidden] && opaque[hidden]!.end <= start) hidden++;
    const spans: NonNullable<Finding['spans']> = [];
    const parts: string[] = [];
    let code = hidden;
    for (let i = run; i < runs.length && runs[i]!.start < end; i++) {
      const line = runs[i]!;
      const limit = Math.min(end, runs[i + 1]?.start ?? end);
      let at = Math.max(line.start, start);
      while (at < limit) {
        while (opaque[code] && opaque[code]!.end <= at) code++;
        const gap = opaque[code];
        const until = Math.min(gap?.start ?? limit, limit);
        const raw = text.slice(at, until);
        parts.push(raw);
        if (gap && gap.start < limit) parts.push(' ');
        const part = raw.trim();
        if (part) {
          const from = line.pos + at - line.start + raw.indexOf(part);
          spans.push({ from, to: from + part.length });
        }
        at = gap ? gap.end : limit;
      }
    }
    if (spans.length)
      findings.push({
        type,
        from: spans[0]!.from,
        to: spans.at(-1)!.to,
        text: parts.join('').trim(),
        ...(advice && { advice }),
        ...(spans.length > 1 && { spans }),
      });
  }
  return findings;
}

// Custom rules read the whole text. Like the grader, drop their matches that
// lie entirely inside inline code. Both lists are in order.
function outsideCode(matches: RuleMatch[], opaque: Snapshot['opaque']) {
  let next = 0;
  return matches.filter(({ start, end }) => {
    while (next < opaque.length && opaque[next]!.end <= start) next++;
    const range = opaque[next];
    return !range || start < range.start || end > range.end;
  });
}

export function mapReport(
  snapshot: Snapshot,
  settings: Settings,
  { score, counts, issues }: ReadabilityResult,
  custom?: Awaited<ReturnType<RuleRunner>>
): Report {
  const visible: RuleMatch[] = [];
  for (const { type, range } of issues) {
    if (!settings.disabled.includes(type)) visible.push({ type, ...range });
  }
  if (custom?.issues.length) {
    for (const issue of custom.issues) {
      if (!settings.disabled.includes(issue.type)) visible.push(issue);
    }
    visible.sort((a, b) => a.start - b.start || b.end - a.end);
  }
  const report: Report = {
    score,
    counts,
    issues: mapFindings(snapshot, outsideCode(visible, snapshot.opaque)),
  };
  if (custom) report.ruleErrors = custom.ruleErrors;
  return report;
}

// Edit offsets belong to projected text, where marks occupy no space and a
// structured block may contain several noncontiguous runs. Preserve complete
// code points even when two emoji share one surrogate.
export function textEdit(before: string, after: string) {
  if (before === after) return { from: 0, to: 0, insert: '' };
  let from = 0;
  const limit = Math.min(before.length, after.length);
  while (from < limit && before.charCodeAt(from) === after.charCodeAt(from))
    from++;
  if (
    (before.codePointAt(from - 1) ?? 0) > 0xffff ||
    (after.codePointAt(from - 1) ?? 0) > 0xffff
  )
    from--;
  let to = before.length;
  let end = after.length;
  while (
    to > from &&
    end > from &&
    before.charCodeAt(to - 1) === after.charCodeAt(end - 1)
  ) {
    to--;
    end--;
  }
  if (
    (before.codePointAt(to - 1) ?? 0) > 0xffff ||
    (after.codePointAt(end - 1) ?? 0) > 0xffff
  ) {
    to++;
    end++;
  }
  return { from, to, insert: after.slice(from, end) };
}

// Raw HTML keeps its source, either as marked text or as a whole block.
function isHtml(node: Node, parent: Node) {
  return (
    (parent.type.name === 'mdx_block' && parent.attrs.html) ||
    node.marks.some(
      ({ type, attrs }) => type.name === 'mdx_inline' && attrs.html
    )
  );
}

// Comments, scripts, styles, declarations and tags. Quoted attributes can
// contain a closing bracket. Unclosed comments run to the end of the block.
const markup =
  /<!--[\s\S]*?(?:-->|$)|<(script|style)(?![-\w])[\s\S]*?(?:<\/\1\s*>|$)|<[!?][^<>]*>|<\/?([a-z][^\s<>/]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^<>"'])*>/gi;

// Like the hard breaks and blocks they stand for, these tags end a line. Any
// other tag can sit within a sentence or even a word.
const lineTags = new Set(
  `address article aside blockquote br center dd details dialog div dl dt
   fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main
   menu nav ol option p pre search section summary table tbody td tfoot th
   thead tr ul`.split(/\s+/)
);

// A comment in MDX is an expression with nothing else in it.
const mdxComment = /^\{\s*\/\*(?:(?!\*\/)[\s\S])*\*\/\s*\}$/;

function isMdxComment(node: Node, parent: Node) {
  return (
    (parent.type.name === 'mdx_block' ||
      node.marks.some(({ type }) => type.name === 'mdx_inline')) &&
    mdxComment.test(node.text!)
  );
}

// MDX expressions such as {props.name} are code too. Task markers share their
// mark but do not stand in for a word.
function isCode(node: Node) {
  return node.marks.some(
    ({ type }) =>
      type.name === 'code' ||
      (type.name === 'mdx_inline' && node.text!.startsWith('{'))
  );
}

// Ordinary typing changes a single text block. ProseMirror's diff skips
// unchanged subtrees by identity. Reproject fully for structural changes,
// empty blocks, inline atoms, inline code, raw HTML or structured data with disjoint
// text runs.
export function projectEdit(
  previous: { doc: Node; snapshot: Snapshot },
  doc: Node
) {
  const { text, opaque, runs } = previous.snapshot;
  const start = previous.doc.content.findDiffStart(doc.content);
  if (start === null)
    return {
      snapshot: previous.snapshot,
      edit: { from: 0, to: 0, insert: '' },
    };
  const before = previous.doc.resolve(start);
  const after = doc.resolve(start);
  if (
    !before.parent.isTextblock ||
    !before.parent.sameMarkup(after.parent) ||
    before.start() !== after.start() ||
    before.parent.childCount !== 1 ||
    !before.parent.firstChild?.isText ||
    after.parent.childCount !== 1 ||
    !after.parent.firstChild?.isText ||
    isCode(before.parent.firstChild) ||
    isCode(after.parent.firstChild) ||
    isHtml(before.parent.firstChild, before.parent) ||
    isHtml(after.parent.firstChild, after.parent) ||
    isMdxComment(before.parent.firstChild, before.parent) ||
    isMdxComment(after.parent.firstChild, after.parent) ||
    blockFormat(before.parent) ||
    blockFormat(after.parent)
  )
    return;
  const end = previous.doc.content.findDiffEnd(doc.content);
  // With repeated paragraphs the backwards diff can end in an earlier
  // block than the forward diff began in.
  if (
    !end ||
    end.a < before.start() ||
    end.a > before.end() ||
    end.b < after.start() ||
    end.b > after.end()
  )
    return;
  const blockStart = before.start();
  const run = runs.find(({ pos }) => pos === blockStart);
  if (!run) return;
  const change = textEdit(before.parent.textContent, after.parent.textContent);
  const from = run.start + change.from;
  const to = run.start + change.to;
  const insert = change.insert;
  const delta = insert.length - (to - from);
  return {
    edit: { from, to, insert },
    snapshot: {
      text: text.slice(0, from) + insert + text.slice(to),
      // The edited block has no inline code, so no range contains the edit.
      opaque: delta
        ? opaque.map((r) =>
            r.start < to ? r : { start: r.start + delta, end: r.end + delta }
          )
        : opaque,
      runs: delta
        ? runs.map((r) =>
            r.start <= run.start
              ? r
              : {
                  start: r.start + delta,
                  pos: r.pos + delta,
                }
          )
        : runs,
    },
  };
}

// Cache only relative offsets, including empty results for invalid blocks.
// ProseMirror reuses immutable nodes when a nearby edit shifts their positions.
const cached = new WeakMap<Node, ValueRange[]>();

// Bound work on imported dumps, including when the worker isn't available.
const maxBlocks = 256;
const maxBlockSize = 256 * 1024;
const maxDocumentSize = 512 * 1024;

export function projectWith(
  doc: Node,
  read: (block: DataBlock, node: Node) => ValueRange[] | undefined
): Snapshot {
  const runs: Snapshot['runs'] = [];
  const opaque: { start: number; end: number }[] = [];
  let text = '';
  let end = -1;
  // Where text resumes on the same line after a skipped tag or comment.
  let resume = -1;
  let remaining = maxDocumentSize;
  let blocks = 0;

  // Marks can split a word without using document positions. Any gap means
  // a block, atom or skipped syntax. Keep values on separate lines, except
  // around inline HTML.
  function append(value: string, pos: number) {
    if (pos !== end) {
      if (text.length && pos !== resume) text += '\n';
      runs.push({ start: text.length, pos });
    }
    text += value;
    end = pos + value.length;
  }

  function skip(from: number, to: number) {
    if (from === end || from === resume) resume = to;
  }

  function appendHtml(source: string, pos: number) {
    let from = 0;
    for (const match of source.matchAll(markup)) {
      const { 0: tag, 2: name, index } = match;
      if (index > from) append(source.slice(from, index), pos + from);
      from = index + tag.length;
      if (!name || !lineTags.has(name.toLowerCase()))
        skip(pos + index, pos + from);
    }
    if (from < source.length) append(source.slice(from), pos + from);
  }

  doc.descendants((node, pos, parent) => {
    if (node.isText) {
      if (isHtml(node, parent!)) {
        appendHtml(node.text!, pos);
        return;
      }
      if (isMdxComment(node, parent!)) {
        skip(pos, pos + node.nodeSize);
        return;
      }
      append(node.text!, pos);
      if (isCode(node)) {
        const start = text.length - node.text!.length;
        const last = opaque.at(-1);
        // Other marks, such as bold, can divide one piece of code.
        if (last?.end === start) last.end = text.length;
        else opaque.push({ start, end: text.length });
      }
      return;
    }
    const format = blockFormat(node);
    if (!format) return;
    const size = node.content.size;
    if (
      format === 'code' ||
      !size ||
      blocks >= maxBlocks ||
      size > maxBlockSize ||
      size > remaining
    )
      return false;
    blocks++;
    remaining -= size;
    const source = node.textContent;
    let ranges = cached.get(node);
    if (!ranges) {
      ranges = read({ format, source }, node);
      if (!ranges) return false;
      cached.set(node, ranges);
    }
    for (const range of ranges)
      append(source.slice(range.start, range.end), pos + 1 + range.start);
    return false;
  });
  return { text, opaque, runs };
}

// Only new blocks travel to the worker. Ordinary edits need one synchronous
// pass and can immediately start both built-in and custom checks.
export function prepare(doc: Node) {
  const nodes: Node[] = [];
  const blocks: DataBlock[] = [];
  const snapshot = projectWith(doc, (block, node) => {
    nodes.push(node);
    blocks.push(block);
    return undefined;
  });
  if (!blocks.length) return { snapshot };
  return {
    blocks,
    remember(results: ValueRange[][]) {
      nodes.forEach((node, i) => cached.set(node, results[i] ?? []));
    },
  };
}

import { formatMessage, locale } from '../editor/locale.ts';
import type { ExternalMatch, Snapshot } from '../grading/document.ts';
import { pangram } from './messages.en-US.ts';
import {
  maxPangramLength,
  type PangramConfidence,
  type PangramRange,
} from './pangramProtocol.ts';

// Pangram's published false-positive rate levels off within 250 to 500 words.
// Longer excerpts cost more credits without a clear gain.
const excerptWords = 500;
const wholeWords = 600;
// An excerpt covering most of the document saves too little to lose context.
const largestShare = 0.8;

type Range = { start: number; end: number };
type Scan = { text: string; ranges: PangramRange[] };
type Detect = (text: string, signal: AbortSignal) => Promise<PangramRange[]>;

const percent = new Intl.NumberFormat(locale, {
  style: 'percent',
  maximumFractionDigits: 1,
  roundingMode: 'floor',
});

export function describe(confidence: PangramConfidence) {
  if (typeof confidence !== 'number') return pangram.levels[confidence];
  const value =
    confidence >= 0.9995
      ? '>' + percent.format(0.999)
      : percent.format(confidence);
  return formatMessage(pangram.confidence, { confidence: value });
}

export function pangramMatches(ranges: PangramRange[]): ExternalMatch[] {
  return ranges.map(({ start, end, confidence }) => ({
    type: 'pangram.likelyAI',
    start,
    end,
    ...(confidence !== undefined && { advice: describe(confidence) }),
  }));
}

// Keep the grader's UTF-16 positions while withholding inline code and
// expressions. Block code is already absent from the writing projection.
export function scanText({ text, opaque }: Snapshot) {
  if (text.length > maxPangramLength) return;
  let start = 0;
  const parts: string[] = [];
  for (const gap of opaque) {
    parts.push(text.slice(start, gap.start), ' '.repeat(gap.end - gap.start));
    start = gap.end;
  }
  parts.push(text.slice(start));
  const prose = parts.join('');
  return prose.trim() ? prose : '';
}

function words(text: string) {
  return text.match(/\S+/g)?.length ?? 0;
}

// The whole paragraphs that differ. One range covers every edit since the
// last scan. Everything outside it is identical, shifted by delta.
function changes(before: string, after: string) {
  const limit = Math.min(before.length, after.length);
  let from = 0;
  while (from < limit && before[from] === after[from]) from++;
  let tail = 0;
  while (tail < limit - from && before.at(-1 - tail) === after.at(-1 - tail))
    tail++;
  const start = from && after.lastIndexOf('\n', from - 1) + 1;
  const next = after.indexOf('\n', after.length - tail);
  const end = next < 0 ? after.length : next;
  return { start, end, delta: after.length - before.length };
}

// Add whole paragraphs around the change, balancing the context on each side.
function excerpt(text: string, { start, end }: Range): Range {
  let from = start;
  let to = end;
  let before = 0;
  let after = 0;
  let count = words(text.slice(start, end));
  while (count < excerptWords && (from > 0 || to < text.length)) {
    let added;
    if (from > 0 && (before <= after || to === text.length)) {
      const previous = from > 1 ? text.lastIndexOf('\n', from - 2) + 1 : 0;
      added = words(text.slice(previous, from));
      before += added;
      from = previous;
    } else {
      const next = text.indexOf('\n', to + 1);
      const last = next < 0 ? text.length : next;
      added = words(text.slice(to, last));
      after += added;
      to = last;
    }
    count += added;
  }
  return { start: from, end: to };
}

const levels = ['Low', 'Medium', 'High'];

// A joined passage can't claim more confidence than either of its parts.
function lower(a?: PangramConfidence, b?: PangramConfidence) {
  if (typeof a === 'number' && typeof b === 'number') return Math.min(a, b);
  if (typeof a === 'string' && typeof b === 'string')
    return levels.indexOf(a) < levels.indexOf(b) ? a : b;
}

// Use new results only inside the changed paragraphs. If an earlier passage
// ran through them, join its two ends to a new flag that still connects them.
function combine(
  text: string,
  last: Scan,
  { start, end, delta }: ReturnType<typeof changes>,
  fresh: PangramRange[]
) {
  const parts: (PangramRange & { side?: 'cut' | 'new' })[] = [];
  function add(range: PangramRange, side?: 'cut' | 'new') {
    if (range.start < range.end && text.slice(range.start, range.end).trim())
      parts.push({ ...range, side });
  }
  for (const range of last.ranges) {
    const cut =
      range.start < end - delta && range.end > start ? 'cut' : undefined;
    add({ ...range, end: Math.min(range.end, start) }, cut);
    add(
      {
        ...range,
        start: Math.max(range.start + delta, end),
        end: range.end + delta,
      },
      cut
    );
  }
  for (const range of fresh)
    add(
      {
        ...range,
        start: Math.max(range.start, start),
        end: Math.min(range.end, end),
      },
      'new'
    );
  const joined: typeof parts = [];
  for (const part of parts.sort((a, b) => a.start - b.start)) {
    const prior = joined.at(-1);
    if (
      prior?.side &&
      part.side &&
      prior.side !== part.side &&
      !text.slice(prior.end, part.start).trim()
    ) {
      const confidence = lower(prior.confidence, part.confidence);
      joined[joined.length - 1] = {
        start: prior.start,
        end: Math.max(prior.end, part.end),
        ...(confidence !== undefined && { confidence }),
        side: 'new',
      };
    } else joined.push(part);
  }
  return joined.map(({ start, end, confidence }): PangramRange => ({
    start,
    end,
    ...(confidence !== undefined && { confidence }),
  }));
}

// Scan a document in full once, then only the text around later edits. Compare
// with the last finished scan, so edits made during a check are never missed.
export function pangramPassages(detect: Detect) {
  let last: Scan | undefined;

  function target(text: string, change: Range): Range | undefined {
    const total = words(text);
    if (total < wholeWords) return;
    const range = excerpt(text, change);
    if (words(text.slice(range.start, range.end)) <= total * largestShare)
      return range;
  }

  return {
    unchanged: (text: string) => last?.text === text,
    // What still holds before the next result, and what it may change.
    plan(text: string): { kept: PangramRange[]; pending: Range[] } {
      if (!last) return { kept: [], pending: [] };
      if (last.text === text) return { kept: last.ranges, pending: [] };
      const change = changes(last.text, text);
      const { start, end, delta } = change;
      const partial = !!target(text, change);
      const kept: PangramRange[] = [];
      const pending: Range[] = [];
      for (const range of last.ranges) {
        const before = range.end <= start;
        const after = range.start >= end - delta;
        const moved = {
          ...range,
          start: range.start + (after ? delta : 0),
          end: range.end + (before ? 0 : delta),
        };
        if (partial && (before || after)) kept.push(moved);
        else
          pending.push({
            start: before || after ? moved.start : Math.min(range.start, start),
            end: before || after ? moved.end : Math.max(moved.end, end),
          });
      }
      if (partial && !pending.length) pending.push({ start, end });
      return { kept, pending };
    },
    // Flags on text that hasn't changed, for when a check fails or stops.
    remaining(text: string) {
      if (!last || last.text === text) return last?.ranges ?? [];
      return combine(text, last, changes(last.text, text), []);
    },
    async scan(text: string, signal: AbortSignal) {
      if (last?.text === text) return last.ranges;
      const change = last && changes(last.text, text);
      const range = change && target(text, change);
      const found = await detect(
        range ? text.slice(range.start, range.end) : text,
        signal
      );
      signal.throwIfAborted();
      const ranges =
        last && change && range
          ? combine(
              text,
              last,
              change,
              found.map((item) => ({
                ...item,
                start: item.start + range.start,
                end: item.end + range.start,
              }))
            )
          : found;
      last = { text, ranges };
      return ranges;
    },
  };
}

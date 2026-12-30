import type { passageCuts } from './passage.js';
import type { GradedSentence, IncrementalContext } from './contract.js';

export type BlockText = {
  text: string;
  /** Original one-character separator before this block, empty for the first. */
  separator: string;
};
export type BlockInput = BlockText & { spans?: GradedSentence[] };
export type BlockEditor = (
  blocks: readonly BlockText[],
  first: number,
  after: number,
  text: string
) => { first: number; after: number; parts: BlockInput[] };
export type SplitSentences = {
  split(text: string): GradedSentence[];
  context: IncrementalContext;
};

// Group nearby sentences to amortize the cost of offsets and cache links.
// The target size is a tuning choice. Context bounds belong to the splitter.
const targetSize = 384;

function hasContext(
  context: IncrementalContext,
  spans: GradedSentence[],
  first: number,
  end: number
) {
  if (context === 'line') return false;
  const word = spans[first]?.words[0];
  if (!word || end - word.start < context.codeUnits) return false;
  let words = 0;
  for (let i = first; i < spans.length && spans[i]!.start < end; i++) {
    words += spans[i]!.words.length;
    if (words >= context.words) return true;
  }
  return false;
}

function partitionSpans(
  parts: BlockInput[],
  text: string,
  separator: string,
  spans: GradedSentence[],
  context: IncrementalContext,
  cuts?: ReadonlySet<number>,
  allowSpaces = true
) {
  let first = 0;
  let from = 0;
  function take(after: number, end: number) {
    const sentences = spans.slice(first, after);
    // The engine owns fresh mutable spans. Rebase them once before
    // analysis, so we never tokenize a block a second time in isolation.
    if (from) {
      for (const sentence of sentences) {
        sentence.start -= from;
        sentence.end -= from;
        for (const word of sentence.words) {
          word.start -= from;
          word.end -= from;
        }
      }
    }
    parts.push({ text: text.slice(from, end), separator, spans: sentences });
    first = after;
    from = end + 1;
    separator = text.charAt(end);
  }
  for (let i = 1; i < spans.length; i++) {
    const start = spans[i]!.start;
    if (cuts) {
      if (!cuts.has(i)) continue;
      // Prefer line breaks. A short paragraph can be part of a passage
      // spanning several lines, so only cut at a confirmed passage boundary.
      const gap = spans[i - 1]!.end;
      const newline = text
        .slice(gap, start)
        .search(/[\r\n\v\f\u0085\u2028\u2029]/u);
      if (newline >= 0) {
        take(i, gap + newline);
        continue;
      }
      if (!allowSpaces || text.length - start < targetSize) continue;
    } else if (text.length - start < targetSize) break;
    // Cut only at an accepted boundary and an ordinary space. Thin and
    // nonbreaking spaces can be part of a single numeric token.
    if (
      start - from > targetSize &&
      text[start - 1] === ' ' &&
      hasContext(context, spans, first, start - 1) &&
      hasContext(context, spans, i, text.length)
    )
      take(i, start - 1);
  }
  take(spans.length, text.length);
}

/** Rejoin an edited range to unchanged text only at a verified sentence start. */
export function editBlocks(
  blocks: readonly BlockText[],
  first: number,
  after: number,
  text: string,
  splitter?: SplitSentences
) {
  // Include one intact block before the edit. Every nonfinal block has
  // enough context to preserve all decisions before its start.
  if (blocks[first]?.separator === ' ')
    text = blocks[--first]!.text + ' ' + text;
  const parts: BlockInput[] = [];
  // Capture separators so edits and original UTF-16 offsets survive mixed
  // line endings, including the empty block between CR and LF.
  const lines = text.split(/([\r\n\v\f\u0085\u2028\u2029])/u);
  for (let i = 0; i < lines.length; i += 2) {
    let line = lines[i]!;
    const separator =
      i === 0 ? (blocks[first]?.separator ?? '') : lines[i - 1]!;
    const last = i === lines.length - 1;
    if (
      !splitter ||
      splitter.context === 'line' ||
      (line.length < 2 * targetSize &&
        !(last && blocks[after]?.separator === ' '))
    ) {
      parts.push({ text: line, separator });
      continue;
    }
    let spans: GradedSentence[] | undefined;
    let step = 1;
    while (last && blocks[after]?.separator === ' ') {
      // Use one unchanged block as lookahead. A period may have been
      // removed or become an abbreviation, shifting downstream boundaries.
      const scan = splitter.split(line + ' ' + blocks[after]!.text);
      const boundary = scan.findIndex((s) => s.start === line.length + 1);
      if (boundary > 0 && hasContext(splitter.context, scan, 0, line.length)) {
        scan.length = boundary;
        spans = scan;
        break;
      }
      // Grow geometrically if the edit changed how subsequent sentences join.
      for (let n = 0; n < step && blocks[after]?.separator === ' '; n++)
        line += ' ' + blocks[after++]!.text;
      step *= 2;
    }
    partitionSpans(
      parts,
      line,
      separator,
      spans ?? splitter.split(line),
      splitter.context
    );
  }
  return { first, after, parts };
}

/** Regroup just the edited passages and rejoin at an unchanged sentence
 * that also starts a passage for every registered size. */
export function editPassageBlocks(
  blocks: readonly BlockText[],
  first: number,
  after: number,
  text: string,
  splitter: SplitSentences,
  cutsFor: ReturnType<typeof passageCuts>,
  allowSpaces: boolean
) {
  // The splitter may need context to the left within a line. At document
  // end, a newly short tail may need to merge into the previous passage.
  if (first && (blocks[first]!.separator === ' ' || after === blocks.length)) {
    text = blocks[first - 1]!.text + blocks[first]!.separator + text;
    first--;
  }
  let step = 1;
  for (;;) {
    const next = blocks[after];
    // Include one intact passage for lookahead. Its presence also prevents
    // the grouping rule from treating an interior boundary as document end.
    const scan = next ? text + next.separator + next.text : text;
    const spans = splitter.split(scan);
    const cuts = cutsFor(scan, spans);
    const boundary = next
      ? spans.findIndex((s) => s.start > text.length)
      : spans.length;
    if (
      !next ||
      (boundary > 0 &&
        cuts.has(boundary) &&
        (next.separator !== ' ' ||
          (spans[boundary]!.start === text.length + 1 &&
            hasContext(splitter.context, spans, 0, text.length))))
    ) {
      spans.length = boundary;
      const parts: BlockInput[] = [];
      partitionSpans(
        parts,
        text,
        blocks[first]?.separator ?? '',
        spans,
        splitter.context,
        cuts,
        allowSpaces
      );
      return { first, after, parts };
    }
    // A word-count change can shift many subsequent passage boundaries.
    // Double the search window so even a full reflow takes linear work.
    for (let n = 0; n < step && after < blocks.length; n++) {
      const block = blocks[after++]!;
      text += block.separator + block.text;
    }
    step *= 2;
  }
}

export type BlockPosition = { offset: number };

/** Keep positions on the left relative to the start of the document and
 * positions on the right relative to one past its end. Typing at the same
 * location shifts the whole suffix by changing a single number. */
export function blockPositions() {
  let right = 0;
  let limit = 0;

  function start({ offset }: BlockPosition) {
    return offset < 0 ? limit + offset : offset;
  }

  function locate(blocks: readonly BlockPosition[], offset: number) {
    let low = 0;
    let high = blocks.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (start(blocks[mid]!) <= offset) low = mid;
      else high = mid;
    }
    return low;
  }

  function replace(
    blocks: readonly BlockPosition[],
    first: number,
    after: number,
    added: BlockPosition[],
    next: number
  ) {
    const delta = next - (blocks[after] ? start(blocks[after]) : limit);
    if (!delta && first >= right) {
      for (const block of added) block.offset -= limit;
      return;
    }
    if (!delta && after <= right) {
      right += added.length - (after - first);
      return;
    }
    // Only blocks crossed when moving the edit point change coordinates.
    for (let i = right; i < first; i++) blocks[i]!.offset += limit;
    for (let i = after; i < right; i++) blocks[i]!.offset -= limit;
    right = first + added.length;
    limit += delta;
  }

  return { start, locate, replace };
}

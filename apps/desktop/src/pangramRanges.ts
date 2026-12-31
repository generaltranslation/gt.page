import type { PangramRange as Range } from '../../page/src/library/pangramProtocol.ts';

function invalid(): never {
  // A provider error must not echo the draft into logs or the UI.
  throw new Error('Invalid Pangram result');
}

function record(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

// Pangram indexes its own normalized text. Match only equivalent graphemes
// and whitespace, preserving both endpoints in the original UTF-16 string.
function projection(text: string) {
  const original: number[] = [];
  const normalized: number[] = [];
  let plain = '';
  let last = 0;
  function boundary(offset: number) {
    original[plain.length] = offset;
    normalized[offset] = plain.length;
  }
  for (const { segment, index } of new Intl.Segmenter('en').segment(text)) {
    if (!segment.trim()) continue;
    if (plain && index > last) plain += ' ';
    boundary(index);
    plain += segment.normalize();
    last = index + segment.length;
    boundary(last);
  }
  return { plain, original, normalized };
}

function locate(
  item: Record<string, unknown>,
  source: string,
  analysis: ReturnType<typeof projection>,
  points: number[]
): Range {
  const from = 'start_index' in item ? item.start_index : item.start;
  const to = 'end_index' in item ? item.end_index : item.end;
  if (item.text !== undefined && typeof item.text !== 'string') invalid();
  const quote = item.text?.trim().replace(/\s+/gu, ' ').normalize();
  if (quote === '') invalid();
  if (from === undefined && to === undefined && quote) {
    const start = analysis.plain.indexOf(quote);
    if (start < 0 || start !== analysis.plain.lastIndexOf(quote)) invalid();
    return { start, end: start + quote.length };
  }
  if (
    typeof from !== 'number' ||
    typeof to !== 'number' ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 0 ||
    to <= from ||
    to > source.length
  )
    invalid();

  function match(a?: number, b?: number) {
    if (a === undefined || b === undefined) return;
    const part = source.slice(a, b);
    const start = analysis.normalized[b - part.trimStart().length];
    const end = analysis.normalized[a + part.trimEnd().length];
    if (start === undefined || end === undefined || start >= end) return;
    if (quote && analysis.plain.slice(start, end) !== quote) return;
    return { start, end };
  }
  // The service counts code points. Accept UTF-16 offsets only if the
  // supplied quote proves the location, including after an emoji.
  const byPoint = match(points[from], points[to]);
  const byUnit = quote && points[to] !== to ? match(from, to) : undefined;
  if (byPoint && byUnit && byPoint.start !== byUnit.start) invalid();
  return byPoint ?? byUnit ?? invalid();
}

export function pangramRanges(text: string, result: unknown): Range[] {
  const data = record(result);
  const entries = 'windows' in data ? data.windows : data.segments;
  const source = data.text === undefined ? text : data.text;
  if (
    typeof source !== 'string' ||
    !source.trim() ||
    !Array.isArray(entries) ||
    !entries.length ||
    data.truncated ||
    data.segments_truncated ||
    (data.stage !== undefined && data.stage !== 'STAGE_SUCCESS')
  )
    invalid();
  const analysis = projection(source);
  const document = text === source ? analysis : projection(text);
  if (analysis.plain !== document.plain) invalid();
  const points = [0];
  let offset = 0;
  for (const char of source) points.push((offset += char.length));

  const matches: Range[] = [];
  let assisted = 0;
  for (const entry of entries) {
    const item = record(entry);
    const range = locate(item, source, analysis, points);
    const start = document.original[range.start];
    const end = document.original[range.end];
    if (start === undefined || end === undefined) invalid();
    if (item.label === 'AI-Generated') {
      const range: Range = { start, end };
      // Only the window's own classification confidence applies here.
      // AI assistance and the fraction of the document flagged are different.
      const score = item.calibrated_confidence;
      const level = item.confidence;
      if (typeof score === 'number' && score >= 0 && score <= 1)
        range.confidence = score;
      else if (level === 'High' || level === 'Medium' || level === 'Low')
        range.confidence = level;
      matches.push(range);
    } else if (item.label === 'AI-Assisted') assisted++;
    else if (item.label !== 'Human Written') invalid();
  }
  // A paged or otherwise partial reply can omit an entire class of segments.
  const human = entries.length - matches.length - assisted;
  for (const [count, actual] of [
    [data.num_ai_segments, matches.length],
    [data.num_ai_assisted_segments, assisted],
    [data.num_human_segments, human],
  ])
    if (count !== undefined && count !== actual) invalid();
  const merged: Range[] = [];
  for (const range of matches.sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && range.start < last.end && range.confidence === last.confidence)
      last.end = Math.max(last.end, range.end);
    else merged.push(range);
  }
  return merged;
}

export type DataBlock = { format: 'json' | 'yaml'; source: string };
export type ValueRange = { start: number; end: number };

export type AddValue = (start: number, end: number, escaped: boolean) => void;

let words: Intl.Segmenter | undefined;

// Two words are enough for a short title. Reject identifiers, addresses and
// paths before paying for word segmentation. Don't require spaces in scripts
// where words are commonly written together.
function isProse(value: string): boolean {
  if (
    value.length < 2 ||
    /^(?:[a-z][a-z\d+.-]*:\/\/|www\.|mailto:|[a-z]:[\\/]|\.{0,2}\/|~\/|\\\\)/i.test(
      value
    )
  )
    return false;

  if (/\s/u.test(value)) {
    let seen = false;
    for (const [word] of value.matchAll(/\S+/gu)) {
      if (!/\p{L}/u.test(word)) continue;
      if (seen) return true;
      seen = true;
    }
    return false;
  }
  if (!/\P{ASCII}/u.test(value) || /[._/@\\-]/.test(value)) return false;
  if (typeof Intl.Segmenter !== 'function') return false;
  words ??= new Intl.Segmenter(undefined, { granularity: 'word' });
  let count = 0;
  for (const segment of words.segment(value)) {
    if (segment.isWordLike && /\p{L}/u.test(segment.segment) && ++count === 2)
      return true;
  }
  return false;
}

// Keep runs contiguous in the source. Line breaks and encoded characters
// divide runs, while escaped punctuation can stay inside the same sentence.
const escapes = /\\(?:u[\da-fA-F]{4}|U[\da-fA-F]{8}|x[\da-fA-F]{2}|.)|\n/g;

export function valueRanges(
  { format, source }: DataBlock,
  yaml?: (source: string, add: AddValue) => void
): ValueRange[] {
  const ranges: ValueRange[] = [];

  function line(raw: string, offset: number) {
    const text = raw.trim();
    if (!isProse(text)) return;
    const start = offset + raw.length - raw.trimStart().length;
    ranges.push({ start, end: start + text.length });
  }

  function add(start: number, end: number, escaped: boolean) {
    const raw = source.slice(start, end);
    if (!raw.includes('\n') && !(escaped && raw.includes('\\'))) {
      line(raw, start);
      return;
    }
    let offset = 0;
    for (const match of raw.matchAll(escaped ? escapes : /\n/g)) {
      const token = match[0];
      if (token === '\\"' || token === '\\\\' || token === '\\/') continue;
      line(raw.slice(offset, match.index), start + offset);
      offset = match.index + token.length;
    }
    line(raw.slice(offset), start + offset);
  }

  try {
    if (format === 'json') {
      // Validate in native code, then walk strings in source order. Only
      // object keys can be followed by a colon in valid JSON.
      JSON.parse(source);
      for (const match of source.matchAll(/"((?:[^"\\]|\\.)*)"\s*(:?)/g)) {
        if (!match[2])
          add(match.index + 1, match.index + 1 + match[1]!.length, true);
      }
    } else yaml?.(source, add);
  } catch {
    // Incomplete edits and excessively nested inputs must not block grading.
    return [];
  }
  return ranges;
}

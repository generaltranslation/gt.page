export const fixLimits = {
  // At either threshold, require an explicit request for each new fix.
  manualAtIssues: 40,
  manualAtSize: 40_000,
  callsPerMinute: 24,
  batch: 8,
  lookup: 32,
  context: 160,
  text: 4000,
} as const;

type Excerpt = { before: string; text: string; after: string };

// Moving a phrase into a rewrite without including its old location in
// the quote leaves both copies in the sentence. Ask for a wider quote.
function wordPairs(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  return words.slice(1).map((word, i) => words[i] + ' ' + word);
}

function splitsWord(left: string, right: string) {
  return /[\p{L}\p{M}\p{N}]$/u.test(left) && /^[\p{L}\p{M}\p{N}]/u.test(right);
}

// Resolve the quote and whitespace once, relative to the highlight. Review
// must see exactly what the editor will insert between the untouched ends.
export function fixEdit(
  passage: Excerpt,
  replacement: string,
  original = passage.text
) {
  const { before, text, after } = passage;
  let from = 0;
  let to = text.length;
  if (original !== text) {
    const source = before + text + after;
    const start = source.indexOf(original);
    from = start - before.length;
    to = from + original.length;
    if (
      !replacement ||
      start < 0 ||
      start !== source.lastIndexOf(original) ||
      from > 0 ||
      to < text.length
    )
      return;
  } else if (!replacement) {
    if ((!before || before.endsWith(' ')) && after.startsWith(' ')) to++;
    if (before.endsWith(' ') && (!after || /^[.,!?;:]/.test(after))) from--;
  }
  const left = before.slice(0, before.length + from);
  const right = after.slice(to - text.length);
  if (
    original !== text &&
    (splitsWord(left, original) || splitsWord(original, right))
  )
    return;
  const outside = new Set([...wordPairs(left), ...wordPairs(right)]);
  for (const pair of wordPairs(original)) outside.delete(pair);
  const copiesContext = wordPairs(replacement).some((pair) =>
    outside.has(pair)
  );
  return { from, to, result: left + replacement + right, copiesContext };
}

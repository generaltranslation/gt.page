import type { Sentence } from './segment.js';

interface ScoreAdjustments {
  sentenceCost: number;
  wordCost(index: number, lengthCost: number): number;
}

// Count code points without allocating a match for every letter. Check
// ASCII A-Z and a-z directly and use Unicode letter categories elsewhere.
export function countLetters(text: string): number {
  let letters = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    if (code < 128) {
      if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) letters++;
    } else {
      if (/\p{L}/u.test(String.fromCodePoint(code))) letters++;
      if (code > 0xffff) i++;
    }
  }
  return letters;
}

function wordEffort(
  form: string,
  index: number,
  adjustments?: ScoreAdjustments
): number {
  // Plain lowercase words already have one letter per code unit.
  let letters = form.length;
  if (!/^[a-z]+$/.test(form)) {
    if (/^(?:https?:\/\/|www\.)|@/u.test(form)) return 1;
    letters = countLetters(form.normalize('NFD'));
    if (!letters) return 0.25;
  }
  const length = 0.18 * Math.min(7, Math.max(0, letters - 4));
  return adjustments ? adjustments.wordCost(index, length) : length;
}

// Keep full precision until the final word-weighted document average.
export function sentenceGrade(
  { words }: Sentence,
  adjustments?: ScoreAdjustments
): number {
  let effort = 0;
  let squaredEffort = 0;
  for (let i = 0; i < words.length; i++) {
    const cost = wordEffort(words[i].form, i, adjustments);
    effort += cost;
    squaredEffort += cost * cost;
  }

  // Two virtual words of average effort temper very short samples.
  // Blend the mean with the root mean square. A single difficult term
  // still matters when the other words in a sentence are short.
  const mean = (effort + 0.6) / (words.length + 2);
  const rms = Math.sqrt((squaredEffort + 0.18) / (words.length + 2));
  const lexical = 4 * mean + 1.5 * rms;
  const load = Math.max(0, words.length - 3);
  const length = 0.31 * Math.min(24, load) + 0.15 * Math.max(0, load - 24);
  return Math.min(18, 1 + lexical + length + (adjustments?.sentenceCost ?? 0));
}

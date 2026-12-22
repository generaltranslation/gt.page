import type { Sentence } from './segment.js';
import { clauseLoad } from './syntax.js';
import { specialistTerms } from './terminology.js';

// Length and vowel runs are separate signals. Neither is a dictionary of
// syllables. Bound both to limit the influence of names and technical terms.
function wordEffort(form: string, english: boolean): number {
  if (/^(?:https?:\/\/|www\.)|@/u.test(form)) return 1;
  const base = form.normalize('NFD').replace(/\p{M}/gu, '');
  const letters = base.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return 0.25;
  const length = 0.18 * Math.min(7, Math.max(0, letters - 4));
  if (!english) return length;
  const runs = base.match(/[aeiouy]+/g)?.length ?? 0;
  const silent = /(?:[^aeiouyl]e|[^aeioutyd]ed)$/.test(base);
  const extraRuns = Math.max(0, runs - 1 - Number(silent));
  return length + 0.52 * Math.min(4, extraRuns);
}

// Keep full precision until the final word-weighted document average.
export function sentenceGrade(
  text: string,
  { words }: Sentence,
  english: boolean
): number {
  const technical = english ? specialistTerms(text, words) : undefined;
  let effort = 0;
  let squaredEffort = 0;
  for (const [i, word] of words.entries()) {
    const base = wordEffort(word.form, english);
    // A short technical term can take as much effort as a long one.
    const cost = technical?.[i] ? Math.max(2.5, base) : base;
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
  // Count the prerequisite knowledge once per sentence. Repeated uses
  // still contribute to the lexical average without stacking this penalty.
  const prerequisite = technical?.includes(true) ? 2 : 0;
  const clauses = english ? clauseLoad(text, words) : 0;
  return Math.min(18, 1 + lexical + length + clauses + prerequisite);
}

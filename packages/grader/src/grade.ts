import type { Sentence } from './segment.js';
import { clauseLoad } from './syntax.js';
import { specialistTerms } from './terminology.js';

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

// Length and vowel runs are separate signals. Neither is a dictionary of
// syllables. Bound both to limit the influence of names and technical terms.
function wordEffort(form: string, english: boolean): number {
  // Plain lowercase words already have one letter per code unit.
  let base = form;
  let letters = form.length;
  if (!/^[a-z]+$/.test(form)) {
    if (/^(?:https?:\/\/|www\.)|@/u.test(form)) return 1;
    base = form.normalize('NFD').replace(/\p{M}/gu, '');
    letters = countLetters(base);
    if (!letters) return 0.25;
  }
  const length = 0.18 * Math.min(7, Math.max(0, letters - 4));
  if (!english || base.length < 3) return length;
  let runs = 0;
  let previousVowel = false;
  for (let i = 0; i < base.length; i++) {
    const vowel = 'aeiouy'.includes(base[i]);
    if (vowel && !previousVowel) runs++;
    previousVowel = vowel;
  }
  if (runs < 2) return length;
  const silent = /(?:[^aeiouyl]e|[^aeioutyd]ed)$/.test(base);
  const extraRuns = runs - 1 - Number(silent);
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
  let prerequisite = 0;
  for (let i = 0; i < words.length; i++) {
    let cost = wordEffort(words[i].form, english);
    // Apply the technical minimum per word and the prerequisite once per sentence.
    if (technical?.[i]) {
      cost = Math.max(2.5, cost);
      prerequisite = 2;
    }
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
  const clauses = english ? clauseLoad(text, words) : 0;
  return Math.min(18, 1 + lexical + length + clauses + prerequisite);
}

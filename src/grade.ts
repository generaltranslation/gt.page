import type { Sentence } from './segment.js';

const subordinators = new Set(
  'although because if unless until whereas while whenever when though whether which whose who whom'.split(
    ' '
  )
);
const subjectStarters = new Set(
  'a an the his her their its my our your i you he she it they we this those these'.split(
    ' '
  )
);
const coordinators = new Set('and but or yet so nor for'.split(' '));

// Length and vowel runs are separate signals. Neither is a dictionary of
// syllables. Bound both to limit the influence of names and technical terms.
function wordEffort(form: string): number {
  if (/^(?:https?:\/\/|www\.)|@/u.test(form)) return 1;
  const base = form.normalize('NFD').replace(/\p{M}/gu, '');
  const letters = base.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return 0.25;
  const runs = base.match(/[aeiouy]+/g)?.length ?? 0;
  const silent = /(?:[^aeiouyl]e|[^aeioutyd]ed)$/.test(base);
  const extraRuns = Math.max(0, runs - 1 - Number(silent));
  return (
    0.18 * Math.min(7, Math.max(0, letters - 4)) + 0.52 * Math.min(4, extraRuns)
  );
}

// Keep full precision until the final word-weighted document average.
export function sentenceGrade(text: string, { words }: Sentence): number {
  let effort = 0;
  let squaredEffort = 0;
  let clauses = 0;
  let lastCue = -2;
  for (const [i, word] of words.entries()) {
    const cost = wordEffort(word.form);
    effort += cost;
    squaredEffort += cost * cost;
    // Allow two words on either side and count adjacent cues just once.
    if (i < 2 || i + 2 >= words.length || i === lastCue + 1) continue;
    const gap = text.slice(words[i - 1].end, word.start);
    if (
      subordinators.has(word.form) ||
      // A fresh subject after “that” suggests an embedded clause.
      (word.form === 'that' && subjectStarters.has(words[i + 1].form)) ||
      /[;:—(]/u.test(gap) ||
      (gap.includes(',') && coordinators.has(word.form))
    ) {
      clauses++;
      lastCue = i;
    }
  }

  // Two virtual words of average effort temper very short samples.
  // Blend the mean with the root mean square. A single difficult term
  // still matters when the other words in a sentence are short.
  const mean = (effort + 0.6) / (words.length + 2);
  const rms = Math.sqrt((squaredEffort + 0.18) / (words.length + 2));
  const lexical = 4 * mean + 1.5 * rms;
  const load = Math.max(0, words.length - 3);
  const length = 0.31 * Math.min(24, load) + 0.15 * Math.max(0, load - 24);
  return Math.min(18, 1 + lexical + length + Math.min(4, clauses));
}

import type { Word } from './segmenter.js';
import { clauseLoad } from './syntax.js';
import { specialistTerms } from './terminology.js';
import { vowelEffort } from './vowels.js';

/** English adjustments to word length costs and sentence difficulty. */
export function englishScoring(text: string, words: Word[]) {
  const technical = specialistTerms(text, words);
  return {
    // Specialist knowledge adds a prerequisite once per sentence.
    sentenceCost: clauseLoad(text, words) + (technical.includes(true) ? 2 : 0),
    wordCost(index: number, lengthCost: number) {
      const cost = lengthCost + vowelEffort(words[index].form);
      return technical[index] ? Math.max(2.5, cost) : cost;
    },
  };
}

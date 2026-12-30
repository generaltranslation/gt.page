import { compileRules, englishRules, isEnglishRule } from './rules.js';
import { difficulty } from './difficulty.js';
import { sentenceGrade } from './scoring.js';
import { normalizeWord, segment, type Word } from './segmenter.js';

// Spell out the signature so libraries that extend English can emit their
// declarations without naming a private module.
const scoreSentence: (
  sentence: { readonly words: readonly Readonly<Word>[] },
  text: string
) => number = sentenceGrade;

/** Dialect-neutral English. Regional packages extend it with their own tag. */
export const en = Object.freeze({
  locale: 'en',
  // Extensions can mix original and custom rules even without compileRules.
  ruleNamespace(name: string, rule: unknown): 'english' | 'language' {
    return isEnglishRule(name, rule) ? 'english' : 'language';
  },
  segmenter: segment,
  blockLocal: Object.freeze([
    scoreSentence,
    compileRules,
    ...Object.values(englishRules),
  ]),
  normalizeWord,
  scoring: Object.freeze({ sentence: scoreSentence }),
  difficulty,
  rules: englishRules,
  compileRules,
});

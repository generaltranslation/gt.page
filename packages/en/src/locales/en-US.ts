import { compileRules, englishRules, isEnglishRule } from '../rules.js';
import { englishScoring } from '../scoring.js';
import { normalizeWord, segment } from '../segmenter.js';

/** US English is assembled here so each component can also be used independently. */
export const enUS = Object.freeze({
  locale: 'en-US',
  // Extensions can mix original and custom rules even without compileRules.
  ruleNamespace(name: string, rule: unknown): 'english' | 'language' {
    return isEnglishRule(name, rule) ? 'english' : 'language';
  },
  segmenter: segment,
  blockLocal: Object.freeze([
    englishScoring,
    compileRules,
    ...Object.values(englishRules),
  ]),
  normalizeWord,
  scoring: Object.freeze({ adjustments: englishScoring }),
  rules: englishRules,
  compileRules,
});

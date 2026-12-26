import type { Sentence } from './segment.js';
import type { Issue, IssueType } from './types.js';
import { adverb, intensifier } from './usage/modifiers.js';
import { passive } from './usage/passive.js';
import {
  complex,
  filler,
  negativeOrIndirect,
  qualifier,
} from './usage/phrases.js';
import type { UsageDetector, UsageRun } from './usage/run.js';
import { hiddenAction, weakVerbUse } from './usage/verbs.js';

type UsageType = Exclude<IssueType, 'hard' | 'veryHard'>;
export const usageDetectors: Record<UsageType, UsageDetector> = {
  passive,
  hiddenAction,
  weakVerbUse,
  qualifier,
  filler,
  complex,
  negativeOrIndirect,
  intensifier,
  adverb,
};

export function selectUsage(enabled: ReadonlySet<IssueType>) {
  const checks = (Object.keys(usageDetectors) as UsageType[])
    .filter((type) => enabled.has(type))
    .map((type) => ({ type, detect: usageDetectors[type] }));
  if (!checks.length) return undefined;

  return (text: string, { words }: Sentence, issues: Issue<string>[]) => {
    // Punctuation can end a phrase but cannot join two unrelated words.
    for (let i = 0; i < words.length; ) {
      const first = i;
      const forms = [words[i++].form];
      while (i < words.length) {
        const gap = text.slice(words[i - 1].end, words[i].start);
        if (gap !== ' ' && /\S/.test(gap)) break;
        forms.push(words[i++].form);
      }
      const run: UsageRun = { text, words, first, forms };
      for (const { type, detect } of checks) {
        detect(run, (start, end, offset) => {
          issues.push({
            type,
            start: offset ?? words[first + start].start,
            end: words[first + end].end,
          });
        });
      }
    }
  };
}

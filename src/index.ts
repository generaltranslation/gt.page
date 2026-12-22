import { sentenceGrade } from './grade.js';
import { segment } from './segment.js';
import type { Issue, ReadabilityOptions, ReadabilityResult } from './types.js';
import { usage } from './usage.js';

export type {
  Issue,
  IssueType,
  ReadabilityOptions,
  ReadabilityResult,
} from './types.js';

// Each target starts a four-grade band of hard sentences.
const targets = {
  ACCESSIBLE: 8,
  NORMAL: 10,
  TECHNICAL: 14,
};
const hardBandWidth = 4;

/** Estimate the reading grade of en-US prose and find actionable writing issues. */
export function readability(
  text: string,
  { locale = 'en-US', target = 'NORMAL' }: ReadabilityOptions = {}
): ReadabilityResult {
  if (locale !== 'en-US') throw new RangeError('Only en-US is supported');
  if (!Object.hasOwn(targets, target))
    throw new RangeError('Unknown reading target');
  const hard = targets[target];
  const veryHard = hard + hardBandWidth;
  const sentences = segment(text);
  const issues: Issue[] = [];
  let total = 0;
  let words = 0;

  for (const sentence of sentences) {
    const grade = sentenceGrade(text, sentence);
    total += grade * sentence.words.length;
    words += sentence.words.length;
    const level = Math.round(grade);
    if (level >= hard) {
      issues.push({
        type: level >= veryHard ? 'veryHard' : 'hard',
        start: sentence.start,
        end: sentence.end,
      });
    }
    for (const issue of usage(text, sentence)) issues.push(issue);
  }

  // Normalize only for counting. Every returned offset addresses the original text.
  const letters = text.normalize('NFC').match(/\p{L}/gu)?.length ?? 0;
  issues.sort((a, b) => a.start - b.start || b.end - a.end);
  return {
    score: words ? Math.round(total / words) : 0,
    letters,
    words,
    sentences: sentences.length,
    issues,
  };
}

import type { IssueType } from '../types.js';

// Keys are stable API identifiers. Only the displayed values are translated.
export const labels = {
  hard: 'Hard to read',
  veryHard: 'Very hard to read',
  complex: 'Complex wording',
  passive: 'Passive voice',
  adverb: 'Adverb',
  qualifier: 'Qualifier',
  intensifier: 'Intensifier',
  filler: 'Filler',
  weakVerbUse: 'Weak verb',
  hiddenAction: 'Hidden action',
  negativeOrIndirect: 'Negative or indirect wording',
} as const satisfies Record<IssueType, string>;

export const errors = {
  invalidLocale: 'Invalid locale',
  unknownTarget: 'Unknown reading target',
  invalidSegmenter: "Expected 'intl' or a segmenter function",
  invalidSpans: 'Expected a synchronous iterable of spans',
  invalidSentence: 'Invalid UTF-16 sentence range or order',
  invalidWord: 'Invalid UTF-16 word range or order',
  invalidForm: 'Expected a nonempty word form',
  invalidDetectors: 'Expected an array of detector functions',
  invalidDetector: 'Expected a detector function',
  unknownBuiltIn: 'Unknown built-in detector: {name}',
  invalidBuiltIns: 'Invalid builtIns setting',
  invalidFlag: 'Expected a boolean for {name}',
  invalidIssueType: 'Expected a nonempty issue type',
  invalidRange: 'Invalid UTF-16 range for {name}',
  invalidResult: 'Expected an issue or iterable of issues',
} as const;

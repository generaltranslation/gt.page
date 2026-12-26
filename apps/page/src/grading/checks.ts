import type { IssueType } from 'gt-grader';

// Shared display order and allowlist for preferences from older editors.
// Never pass unknown or custom detector IDs to the built-in grader.
export const checkTypes = [
  'hard',
  'veryHard',
  'adverb',
  'passive',
  'complex',
  'qualifier',
  'intensifier',
  'filler',
  'weakVerbUse',
  'hiddenAction',
  'negativeOrIndirect',
] as const satisfies readonly IssueType[];

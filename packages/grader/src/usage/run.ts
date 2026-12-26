import type { Word } from '../segment.js';

export interface UsagePhrase {
  type: 'filler' | 'complex' | 'negativeOrIndirect' | 'qualifier';
  forms: string[];
  introductory: boolean;
}

/** The forms in one uninterrupted run, alongside the original sentence offsets. */
export interface UsageRun {
  text: string;
  words: Word[];
  first: number;
  forms: string[];
  phrases?: (UsagePhrase | undefined)[];
}

/** Report inclusive word indices in this run, optionally starting inside a token. */
export type UsageDetector = (
  run: UsageRun,
  report: (first: number, last: number, startOffset?: number) => void
) => void;

export type IssueType =
  | 'hard'
  | 'veryHard'
  | 'complex'
  | 'passive'
  | 'adverb'
  | 'qualifier'
  | 'intensifier'
  | 'filler'
  | 'weakVerbUse'
  | 'hiddenAction'
  | 'negativeOrIndirect';

export interface Issue {
  type: IssueType;
  /** Inclusive UTF-16 offset in the original input. */
  start: number;
  /** Exclusive UTF-16 offset in the original input. */
  end: number;
}

export interface ReadabilityOptions {
  /** Only US English is supported. Omit this option to use en-US. */
  locale?: 'en-US';
  /** Changes the difficulty cutoffs for individual sentences only. */
  target?: 'ACCESSIBLE' | 'NORMAL' | 'TECHNICAL';
}

export interface ReadabilityResult {
  /** Approximate grade from 1 to 18. Zero means no words. */
  score: number;
  letters: number;
  words: number;
  sentences: number;
  /** Complete findings in input order. Ranges may overlap. */
  issues: Issue[];
}

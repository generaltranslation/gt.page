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

export interface Issue<Kind extends string = IssueType> {
  type: Kind;
  /** Inclusive UTF-16 offset in the original input. */
  start: number;
  /** Exclusive UTF-16 offset in the original input. */
  end: number;
}

export type Target = 'ACCESSIBLE' | 'NORMAL' | 'TECHNICAL';

export interface ReadabilityOptions {
  /** BCP 47 language tag, defaulting to en-US. */
  locale?: string;
  /** Changes the difficulty cutoffs for individual sentences only. */
  target?: Target;
}

export interface ReadabilityResult<Kind extends string = IssueType> {
  /** Approximate grade from 1 to 18. Zero means no words. */
  score: number;
  letters: number;
  words: number;
  sentences: number;
  /** Complete findings in input order. Ranges may overlap. */
  issues: Issue<Kind>[];
}

/** Omit for all built-ins. Use a list to select checks or a map to override defaults. */
export type BuiltIns =
  | boolean
  | readonly IssueType[]
  | Readonly<Partial<Record<IssueType, boolean>>>;

export type DetectorContext = Readonly<
  Required<ReadabilityOptions> & Omit<ReadabilityResult, 'issues'>
>;

/** Runs synchronously once per document. All offsets refer to the original text. */
export type Detector<Kind extends string = string> = (
  text: string,
  context: DetectorContext
) => Issue<Kind> | Iterable<Issue<Kind>> | null | undefined;

export interface GraderOptions<
  Custom extends string = string,
> extends ReadabilityOptions {
  builtIns?: BuiltIns;
  /** Additional checks, in registration order. */
  detectors?: readonly Detector<Custom>[];
}

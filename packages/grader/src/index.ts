import {
  defaultChecks,
  runDetectors,
  selectBuiltIns,
  selectDifficulty,
  targets,
} from './detectors.js';
import { countLetters, sentenceGrade } from './grade.js';
import {
  canonicalLocale,
  defaultLocale,
  isEnglishLocale,
  localeSegmenter,
} from './locale.js';
import { errors, labels } from './messages/en-US.js';
import type {
  Detector,
  GraderOptions,
  Issue,
  IssueType,
  ReadabilityResult,
  Target,
} from './types.js';
import { selectUsage } from './usage.js';

export type {
  BuiltIns,
  Detector,
  DetectorContext,
  GraderOptions,
  Issue,
  IssueType,
  ReadabilityOptions,
  ReadabilityResult,
  Segmenter,
  SentenceSpan,
  Target,
  WordSpan,
} from './types.js';

/** Display text for built-in issue types. */
export const issueLabels: Readonly<Record<IssueType, string>> =
  Object.freeze(labels);

// The default checks hold no document state and can be shared by callers
// specifying only a locale, target or custom detectors.
const defaultUsage = selectUsage(defaultChecks);

/** Reusable grader. All per-document state is local to grade(). */
export class Grader<Custom extends string = never> {
  readonly #locale: string;
  readonly #target: Target;
  readonly #english: boolean;
  readonly #segment;
  readonly #difficulty;
  readonly #usage;
  readonly #detectors: readonly Detector<Custom>[];

  constructor({
    locale = defaultLocale,
    target = 'NORMAL',
    segmenter,
    builtIns,
    detectors = [],
  }: GraderOptions<Custom> = {}) {
    this.#locale = canonicalLocale(locale);
    if (typeof target !== 'string' || !Object.hasOwn(targets, target))
      throw new RangeError(errors.unknownTarget);
    if (!Array.isArray(detectors)) throw new TypeError(errors.invalidDetectors);
    for (const detect of detectors) {
      if (typeof detect !== 'function')
        throw new TypeError(errors.invalidDetector);
    }

    const enabled = selectBuiltIns(builtIns);
    this.#target = target;
    this.#english = isEnglishLocale(this.#locale);
    this.#segment = localeSegmenter(this.#locale, segmenter);
    this.#difficulty = selectDifficulty(enabled, target);
    if (this.#english)
      this.#usage =
        enabled === defaultChecks ? defaultUsage : selectUsage(enabled);
    this.#detectors = [...detectors];
  }

  grade(text: string): ReadabilityResult<IssueType | Custom> {
    const sentences = this.#segment(text);
    const issues: Issue<IssueType | Custom>[] = [];
    let total = 0;
    let words = 0;
    for (const sentence of sentences) {
      const score = sentenceGrade(text, sentence, this.#english);
      total += score * sentence.words.length;
      words += sentence.words.length;
      const type = this.#difficulty(score);
      if (type) issues.push({ type, start: sentence.start, end: sentence.end });
      this.#usage?.(text, sentence, issues);
    }
    // Normalize only for counting. Every returned offset addresses the original text.
    const letters = countLetters(text.normalize('NFC'));
    const score = words ? Math.round(total / words) : 0;
    if (this.#detectors.length) {
      runDetectors(
        this.#detectors,
        text,
        {
          locale: this.#locale,
          target: this.#target,
          score,
          letters,
          words,
          sentences: sentences.length,
        },
        issues
      );
    }
    issues.sort((a, b) => a.start - b.start || b.end - a.end);
    return { score, letters, words, sentences: sentences.length, issues };
  }
}

const defaultGrader = new Grader();

/** Grade a single document with the same options as new Grader(options). */
export function grade<Custom extends string = never>(
  text: string,
  options?: GraderOptions<Custom>
): ReadabilityResult<IssueType | Custom> {
  return options === undefined
    ? defaultGrader.grade(text)
    : new Grader(options).grade(text);
}

import { selectRules } from '@gt-grader/en/rules';
import { englishScoring } from '@gt-grader/en/scoring';
import {
  normalizeWord,
  segment,
  type Sentence,
  type Word,
} from '@gt-grader/en/segmenter';
import { defaultChecks } from './detectors.js';
import { errors } from './messages/en-US.js';
import { validRange } from './range.js';
import type { GraderOptions, IssueType, Segmenter } from './types.js';

export const defaultLocale = 'en-US';

export function canonicalLocale(locale: string): string {
  if (locale === defaultLocale) return locale;
  if (typeof locale !== 'string') throw new RangeError(errors.invalidLocale);
  try {
    return Intl.getCanonicalLocales(locale)[0];
  } catch (cause) {
    throw new RangeError(errors.invalidLocale, { cause });
  }
}

const englishRules = {
  segment,
  normalizeWord,
  scoring: englishScoring,
  selectRules,
  defaultRules: selectRules(),
};

/** Select language rules once, independently of any segmentation override. */
export function localeRules(
  locale: string,
  strategy: GraderOptions['segmenter'],
  enabled: ReadonlySet<IssueType>
) {
  const rules =
    locale === 'en' || locale.startsWith('en-') ? englishRules : undefined;
  const normalize =
    rules?.normalizeWord ??
    ((token: string) => token.toLocaleLowerCase(locale).normalize('NFC'));
  let split: (text: string) => Sentence[];
  if (strategy === undefined && rules) split = rules.segment;
  else if (strategy === undefined || strategy === 'intl')
    split = intlSegmenter(locale, normalize);
  else if (typeof strategy === 'function')
    split = (text) => customSegments(text, locale, strategy, normalize);
  else throw new TypeError(errors.invalidSegmenter);

  return {
    segment: split,
    scoring: rules?.scoring,
    check:
      enabled === defaultChecks
        ? rules?.defaultRules
        : rules?.selectRules(enabled),
  };
}

function requireSpans<T>(value: Iterable<T>): Iterable<T> {
  if (!value || typeof value !== 'object' || !(Symbol.iterator in value))
    throw new TypeError(errors.invalidSpans);
  return value;
}

function customSegments(
  text: string,
  locale: string,
  split: Segmenter,
  normalize: (token: string) => string
): Sentence[] {
  const sentences: Sentence[] = [];
  let previousEnd = 0;
  for (const { start, end, words: tokens } of requireSpans(
    split(text, locale)
  )) {
    if (!validRange(text, start, end, previousEnd))
      throw new RangeError(errors.invalidSentence);
    previousEnd = end;

    const words: Word[] = [];
    let cursor = start;
    for (const { start: from, end: to, form } of requireSpans(tokens)) {
      if (!validRange(text, from, to, cursor, end))
        throw new RangeError(errors.invalidWord);
      const value = form === undefined ? normalize(text.slice(from, to)) : form;
      if (typeof value !== 'string' || !value.trim())
        throw new TypeError(errors.invalidForm);
      words.push({ start: from, end: to, form: value });
      cursor = to;
    }
    if (words.length) sentences.push({ start, end, words });
  }
  return sentences;
}

function intlSegmenter(
  locale: string,
  normalize: (token: string) => string
): (text: string) => Sentence[] {
  // Specify a fallback so missing ICU language data cannot make boundaries
  // depend on the machine's default locale.
  const locales = [locale, defaultLocale];
  const sentenceBreaks = new Intl.Segmenter(locales, {
    localeMatcher: 'lookup',
    granularity: 'sentence',
  });
  const wordBreaks = new Intl.Segmenter(locales, {
    localeMatcher: 'lookup',
    granularity: 'word',
  });

  return (text) => {
    const sentences: Sentence[] = [];
    for (const line of text.matchAll(/[^\r\n\v\f\u0085\u2028\u2029]+/gu)) {
      for (const part of sentenceBreaks.segment(line[0])) {
        const offset = line.index + part.index;
        // ICU treats digit keycaps as numbers. Preserve their UTF-16 widths.
        const source = part.segment.replace(/\d\ufe0f?\u20e3/gu, (keycap) =>
          ' '.repeat(keycap.length)
        );
        const words: Word[] = [];
        for (const token of wordBreaks.segment(source)) {
          if (!token.isWordLike) continue;
          const start = offset + token.index;
          words.push({
            start,
            end: start + token.segment.length,
            form: normalize(token.segment),
          });
        }
        if (words.length) {
          sentences.push({
            start: offset + part.segment.search(/\S/u),
            end: offset + part.segment.trimEnd().length,
            words,
          });
        }
      }
    }
    return sentences;
  };
}

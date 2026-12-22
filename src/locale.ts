import { segment, type Sentence, type Word } from './segment.js';

/** The caller passes the canonical locale, including any region or extensions. */
export function isEnglishLocale(locale: string): boolean {
  return locale === 'en' || locale.startsWith('en-');
}

export function localeSegmenter(locale: string): (text: string) => Sentence[] {
  if (isEnglishLocale(locale)) return segment;

  // Specify a fallback so missing ICU language data cannot make boundaries
  // depend on the machine's default locale.
  const locales = [locale, 'en-US'];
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
            form: token.segment.toLocaleLowerCase(locale).normalize('NFC'),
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

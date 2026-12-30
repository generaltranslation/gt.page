import assert from 'node:assert/strict';
import test from 'node:test';
import { grade, Grader, type LocaleResolution } from 'gt-grader';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en';

test('only the canonical en-US locale gets the bundled English rules', () => {
  const text = 'Dr. Roy arrived early. It was quickly reviewed.';
  const expected = new Grader().grade(text);
  assert.ok(expected.issues.some(({ type }) => type === 'english.passive'));
  for (const locale of ['en-US', 'EN-us']) {
    assert.deepEqual(new Grader({ locale }).grade(text), expected);
  }
  for (const locale of ['en', 'en-GB']) {
    const neutral = new CoreGrader({ locale }).grade(text);
    assert.deepEqual(neutral.issues, []);
    assert.deepEqual(new Grader({ locale }).grade(text), neutral);
  }
});

test('language selection is visible even before grading and independent of overrides', () => {
  const defaults: LocaleResolution = {
    requested: null,
    locale: 'en-US',
    language: 'en-US',
    fallback: false,
  };
  assert.deepEqual(
    new Grader({ strictLocale: true }).localeResolution,
    defaults
  );
  const native = new Grader({
    locale: 'EN-us',
    segmenter: 'intl',
    plugins: [],
  });
  assert.deepEqual(native.localeResolution, {
    ...defaults,
    requested: 'EN-us',
  });
  assert.ok(Object.isFrozen(native.localeResolution));
  assert.deepEqual(new CoreGrader().localeResolution, {
    requested: null,
    locale: 'und',
    language: null,
    fallback: true,
  });
  for (const locale of ['en', 'en-GB', 'en-US-u-nu-latn', 'qaa']) {
    const fallback = {
      requested: locale,
      locale,
      language: null,
      fallback: true,
    };
    assert.deepEqual(new Grader({ locale }).localeResolution, fallback);
    assert.deepEqual(
      new CoreGrader({ locale, languages: [enUS] }).localeResolution,
      fallback
    );
    assert.throws(() => new Grader({ locale, strictLocale: true }), {
      name: 'RangeError',
      message: /No language configuration matches/,
    });
  }
  assert.throws(() => new CoreGrader({ strictLocale: true }), /und/);
});

test('explicit aliases select the configured grader for callbacks and sessions', async () => {
  const text = 'The file was quickly deleted by the editor.';
  const options = {
    locale: 'EN',
    localeAliases: { en: 'en-us' },
    strictLocale: true,
  };
  const bundle = new Grader(options);
  const core = new CoreGrader({ ...options, languages: [enUS] });
  options.localeAliases.en = 'fr';
  for (const grader of [bundle, core]) {
    assert.deepEqual(grader.localeResolution, {
      requested: 'EN',
      locale: 'en-US',
      language: 'en-US',
      fallback: false,
    });
    assert.deepEqual(grader.grade(text), grade(text));
    assert.deepEqual(await grader.gradeAsync(text), grade(text));
    const session = grader.createSession();
    assert.deepEqual(session.update(text).result, grade(text));
    session.dispose();
  }
  const grader = new CoreGrader({
    languages: [{ locale: 'fr' }, { locale: 'qaa-XX' }],
    locale: 'qaa',
    localeAliases: { QAA: 'QAA-xx' },
    segmenter(text, locale) {
      assert.equal(locale, 'qaa-XX');
      return enUS.segmenter(text);
    },
    scoring: {
      document({ locale }) {
        assert.equal(locale, 'qaa-XX');
        return 3;
      },
    },
  });
  assert.equal(grader.grade(text).score, 3);
  assert.equal(new Grader({ locale: 'en' }).localeResolution.fallback, true);
});

test('aliases cannot override configurations, chain or point to missing languages', () => {
  const invalid: Record<string, string>[] = [
    { 'EN-us': 'en-US' },
    { en: 'en-US', EN: 'en-US' },
    { en: 'en-GB', 'en-GB': 'en-US' },
    { en: 'en_US' },
    { en_US: 'en-US' },
    { en: 'fr' },
  ];
  for (const localeAliases of invalid) {
    assert.throws(() => new Grader({ localeAliases }), RangeError);
  }
  // @ts-expect-error Validate JavaScript callers as well.
  assert.throws(() => new Grader({ localeAliases: null }), TypeError);
  // @ts-expect-error A string must not silently enable strict mode.
  assert.throws(() => new Grader({ strictLocale: 'false' }), TypeError);
});

test('other languages use native sentence and word boundaries', () => {
  const japanese = new Grader({ locale: 'ja' }).grade(
    '日本です。明日は雨です！'
  );
  assert.equal(japanese.counts.sentences, 2);
  assert.ok(japanese.counts.words > japanese.counts.sentences);
  assert.ok(japanese.score > 0);

  const arabic = new Grader({ locale: 'ar-EG' }).grade('أين أنت؟ هنا ٤٢ كلمة.');
  assert.equal(arabic.counts.sentences, 2);
  assert.equal(arabic.counts.words, 5);
});

test('line boundaries, normalization and emoji filtering survive locale changes', () => {
  const grader = new Grader({ locale: 'fr' });
  const text = '  Café  \r\n  déjà vu\u2028🙂\n   42  ';
  const result = grader.grade(text);
  assert.equal(result.counts.sentences, 3);
  assert.equal(result.counts.words, 4);
  assert.equal(result.counts.letters, 10);
  assert.deepEqual(grader.grade(text.normalize('NFD')), result);
  assert.equal(grader.grade('1️⃣ 👩‍🔬 …').score, 0);
  assert.equal(grader.grade('2️⃣42').counts.words, 1);
});

test('an unsupported ICU locale can still process text without English style rules', () => {
  const text = 'The book was quickly read.';
  for (const locale of ['es-MX', 'qaa']) {
    const grader = new Grader({ locale });
    const result = grader.grade(text);
    assert.equal(result.counts.words, 5);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(grader.grade(text), result);
  }
});

test('difficulty findings keep original UTF-16 offsets across lines and accents', () => {
  const sentence = 'Tre\u0300s ' + 'loin '.repeat(92) + 'ici !';
  const prefix = '🙂 Bonjour.\r\n  ';
  const text = prefix + sentence + '  \u2028 Encore.';
  const { issues } = new Grader({ locale: 'fr-FR' }).grade(text);
  assert.deepEqual(issues, [
    {
      type: 'difficulty.veryHard',
      range: { start: prefix.length, end: prefix.length + sentence.length },
    },
  ]);
});

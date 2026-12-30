import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';
import { defaultPlugins, sentenceDifficulty } from 'gt-grader/plugins';

// Languages without a configuration need a formula from the caller.
const scoring = {
  sentence: ({ words }: { words: readonly unknown[] }) =>
    Math.min(18, words.length),
};

test('en and en-US select the bundled configuration in any letter case', () => {
  const text = 'Dr. Roy arrived early. It was quickly reviewed.';
  const expected = new Grader().grade(text);
  assert.ok(expected.issues.some(({ type }) => type === 'english.passive'));
  const probe = {
    name: 'probe',
    mode: 'sync' as const,
    scope: 'document' as const,
    run({ locale }: { locale: string }) {
      assert.equal(locale, 'en-US');
      return [];
    },
  };
  for (const locale of ['en-US', 'EN-us', 'en', 'EN']) {
    assert.deepEqual(new Grader({ locale }).grade(text), expected);
    const plugins = [...defaultPlugins, probe];
    assert.deepEqual(new Grader({ locale, plugins }).grade(text), expected);
  }
});

test('unconfigured locales are rejected unless the caller supplies scoring', () => {
  for (const locale of ['en-GB', 'fr', 'und']) {
    assert.throws(() => new Grader({ locale }), {
      name: 'RangeError',
      message: new RegExp(
        `No sentence scoring is configured for “${locale}”.*supply scoring\\.sentence`
      ),
    });
    const { score, issues } = new Grader({ locale, scoring }).grade(
      'It was quickly reviewed.'
    );
    assert.equal(score, 4);
    assert.deepEqual(issues, []);
  }
});

test('other languages use native sentence and word boundaries', () => {
  const japanese = new Grader({ locale: 'ja', scoring }).grade(
    '日本です。明日は雨です！'
  );
  assert.equal(japanese.counts.sentences, 2);
  assert.ok(japanese.counts.words > japanese.counts.sentences);

  const arabic = new Grader({ locale: 'ar-EG', scoring }).grade(
    'أين أنت؟ هنا ٤٢ كلمة.'
  );
  assert.equal(arabic.counts.sentences, 2);
  assert.equal(arabic.counts.words, 5);
});

test('line boundaries, normalization and emoji filtering survive locale changes', () => {
  const grader = new Grader({ locale: 'fr', scoring });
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
    const grader = new Grader({ locale, scoring });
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
  const { issues } = new Grader({
    locale: 'fr-FR',
    scoring,
    plugins: [sentenceDifficulty()],
  }).grade(text);
  assert.deepEqual(issues, [
    {
      type: 'difficulty.veryHard',
      range: { start: prefix.length, end: prefix.length + sentence.length },
    },
  ]);
});

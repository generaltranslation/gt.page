import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Grader,
  defineLanguage,
  sentenceDifficulty,
  type Rule,
} from '@gt-grader/core';

test('core has no default language or implicit locale inheritance', () => {
  const text = 'A.';
  const first: Rule = (_text, sentence) => [sentence.words[0]];
  const languages = [
    defineLanguage({ locale: 'qaa', rules: { first } }),
    defineLanguage({ locale: 'qaa-XX', rules: { first, extra: first } }),
  ];
  const base = new Grader({ languages });
  assert.deepEqual(base.grade(text).issues, [
    { type: 'language.first', range: { start: 0, end: 1 } },
  ]);
  const options = { languages, locale: 'QAA-xx' };
  assert.deepEqual(new Grader(options).grade(text).issues, [
    { type: 'language.first', range: { start: 0, end: 1 } },
    { type: 'language.extra', range: { start: 0, end: 1 } },
  ]);
  assert.deepEqual(
    new Grader({ ...options, plugins: [] }).grade(text).issues,
    []
  );
  assert.deepEqual(
    new Grader({ languages, locale: 'qaa-YY' }).grade(text),
    new Grader({ locale: 'qaa-YY' }).grade(text)
  );
  assert.deepEqual(new Grader().grade(text).issues, []);
  const neutral = new Grader({
    plugins: [
      {
        name: 'locale',
        mode: 'sync',
        scope: 'document',
        run: ({ locale }) => [{ type: locale, range: { start: 0, end: 1 } }],
      },
    ],
  }).grade(text);
  assert.deepEqual(neutral.issues, [
    { type: 'locale.und', range: { start: 0, end: 1 } },
  ]);
});

test('language callbacks share normalized words and original UTF-16 offsets', () => {
  const language = defineLanguage({
    locale: 'qaa-xx',
    segmenter(text, locale) {
      assert.equal(locale, 'qaa-XX');
      return [{ start: 0, end: text.length, words: [{ start: 2, end: 4 }] }];
    },
    normalizeWord: (token) => token.normalize('NFC').toUpperCase(),
    rules: {
      mark(_text, sentence) {
        assert.ok(Object.isFrozen(sentence));
        assert.ok(Object.isFrozen(sentence.words));
        assert.ok(Object.isFrozen(sentence.words[0]));
        return sentence.words.filter(({ form }) => form === 'É');
      },
    },
  });
  const result = new Grader({ languages: [language] }).grade('🙂e\u0301!');
  assert.deepEqual(result.issues, [
    { type: 'language.mark', range: { start: 2, end: 4 } },
  ]);
  assert.equal(result.counts.letters, 1);
});

test('language scoring receives the same analysis and issues as grader scoring', () => {
  const language = defineLanguage({
    locale: 'qaa',
    scoring: {
      sentence: ({ words }) => words.length * 2.25,
      document({ sentences, counts, issues }) {
        assert.deepEqual(counts, { words: 3, letters: 3, sentences: 2 });
        assert.deepEqual(
          sentences.map((s) => s.score),
          [2.25, 4.5]
        );
        assert.deepEqual(issues, [
          { type: 'difficulty.veryHard', range: { start: 2, end: 5 } },
        ]);
        return sentences[1].score + issues.length;
      },
    },
  });
  const grader = new Grader({
    languages: [language],
    plugins: [sentenceDifficulty({ hard: 3, veryHard: 5, minWords: 1 })],
  });
  const result = grader.grade('A\nB C');
  assert.equal(result.score, 6);
  assert.deepEqual(result.issues, [
    { type: 'difficulty.veryHard', range: { start: 2, end: 5 } },
  ]);
  assert.equal(grader.grade('').score, 0);
});

test('rounded sentence scores use inclusive plugin thresholds', () => {
  const text = 'We can take the long way home if the road is clear.';
  const plugins = [sentenceDifficulty({ hard: 9, veryHard: 11 })];
  for (const [score, expected] of [
    [8.49, []],
    [8.5, ['difficulty.hard']],
    [10.49, ['difficulty.hard']],
    [10.5, ['difficulty.veryHard']],
  ] as const) {
    const grader = new Grader({ plugins, scoring: { sentence: () => score } });
    assert.deepEqual(
      grader.grade(text).issues.map(({ type }) => type),
      expected
    );
  }
});

test('only the complete difficulty codes are reserved by the default plugins', () => {
  const language = {
    locale: 'qaa',
    rules: {
      hard: () => [{ start: 0, end: 1 }],
      veryHard: () => [{ start: 1, end: 2 }],
    },
  };
  const grader = new Grader({ languages: [language] });
  assert.deepEqual(
    grader.grade('Hi').issues.map(({ type }) => type),
    ['language.hard', 'language.veryHard']
  );
  for (const name of ['hard', 'veryHard']) {
    assert.throws(
      () =>
        new Grader({
          languages: [
            {
              ...language,
              rules: { [name]: () => [] },
              ruleNamespace: () => 'difficulty',
            },
          ],
        }),
      /“difficulty\.(?:hard|veryHard)” is a reserved issue type.*Choose a different rule name or namespace/
    );
  }
});

test('invalid language configurations, scores and rule ranges fail early', () => {
  assert.throws(
    () =>
      new Grader({ languages: [{ locale: 'qaa-XX' }, { locale: 'QAA-xx' }] }),
    /Duplicate language locale “qaa-XX”.*Register each canonical locale only once/
  );
  for (const scoring of [{ sentence: () => NaN }, { document: () => 19 }]) {
    assert.throws(
      () => new Grader({ languages: [{ locale: 'qaa', scoring }] }).grade('A'),
      /finite score/
    );
  }
  const invalid = { locale: 'qaa', normalizeWord: () => ' ' };
  assert.throws(
    () => new Grader({ languages: [invalid] }).grade('A'),
    /word form/
  );
  const rules = { split: () => [{ start: 0, end: 1 }] };
  assert.throws(
    () => new Grader({ languages: [{ locale: 'qaa', rules }] }).grade('🙂A'),
    /Invalid UTF-16 range for rule “split”.*inside the sentence/
  );
});

test('language errors identify the setting or compiled rule that needs fixing', () => {
  assert.throws(
    // @ts-expect-error A JavaScript caller can pass a number here.
    () => defineLanguage({ locale: 'fr', scoring: { document: 12 } }),
    { name: 'TypeError', message: /scoring\.document.*Pass a function/ }
  );
  assert.throws(
    // @ts-expect-error Rule values must be functions.
    () => defineLanguage({ locale: 'fr', rules: { custom: true } }),
    { name: 'TypeError', message: /rule “custom”.*Supply a function/ }
  );
  const language = defineLanguage({
    locale: 'fr',
    rules: { selected: () => [] },
    compileRules: () => () => [{ type: 'other', start: 0, end: 1 }],
  });
  assert.throws(() => new Grader({ languages: [language] }).grade('A'), {
    name: 'TypeError',
    message: /not selected.*map passed to compileRules/,
  });
});

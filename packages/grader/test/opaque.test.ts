import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en';
import { Grader, grade } from 'gt-grader';
import {
  defaultPlugins,
  definePlugin,
  passive,
  sentenceDifficulty,
} from 'gt-grader/plugins';

// Mark opaque ranges with backticks, as a Markdown reader would.
function read(source: string) {
  const opaque: { start: number; end: number }[] = [];
  let text = '';
  for (const [i, part] of source.split('`').entries()) {
    const start = text.length;
    text += part;
    if (i % 2) opaque.push({ start, end: text.length });
  }
  return { text, opaque };
}
function found(source: string) {
  const { text, opaque } = read(source);
  return grade(text, { opaque }).issues.map(({ type, range }) => [
    type,
    text.slice(range.start, range.end),
  ]);
}

test('an opaque range counts as one word at a cost independent of its contents', () => {
  const scores = [
    'x',
    "ReadabilityResult['counts']",
    'a. B! C?\n\nD',
    '😀',
  ].map((code) => {
    const { text, opaque } = read('Import `' + code + '` to read the totals.');
    const result = grade(text, { opaque });
    assert.equal(result.counts.words, 6, code);
    assert.equal(result.counts.sentences, 1, code);
    return new CoreGrader({
      languages: [enUS],
      plugins: [sentenceDifficulty({ hard: 1, veryHard: 18, minWords: 1 })],
      scoring: {
        document({ sentences }) {
          assert.equal(sentences[0]!.words[1]!.form, '\ufffc');
          assert.equal(sentences[0]!.end, text.length);
          return sentences[0]!.score;
        },
      },
    }).grade(text, { opaque }).score;
  });
  assert.equal(new Set(scores).size, 1);
});

test('counts.letters still covers the whole text', () => {
  const { text, opaque } = read('Call `grade` now.');
  assert.equal(grade(text, { opaque }).counts.letters, 12);
});

test('findings inside a range disappear and those around it keep their offsets', () => {
  assert.deepEqual(found('We `utilize` it.'), []);
  assert.deepEqual(found('We utilize `utilize`.'), [
    ['english.complex', 'utilize'],
  ]);
  assert.deepEqual(found('The `foo.bar()` was called by the server.'), [
    ['english.passive', 'was called'],
  ]);
  assert.deepEqual(found('`parse` was called by the server.'), [
    ['english.passive', 'was called'],
  ]);
});

test('sentences can start and end with an opaque range', () => {
  for (const [source, sentences] of [
    ['Call `x`. Then wait.', 2],
    ['Call it. `grade` returns a score.', 2],
    ['Is it done? `grade` returns a score.', 2],
    ['Pass a name, e.g. `grade`, to start.', 1],
    ['`a``b` and `c`', 1],
    ['Use the `id`s from `a`/`b`.', 1],
  ] as const) {
    const { text, opaque } = read(source);
    for (const segmenter of [undefined, 'intl'] as const) {
      if (segmenter && source.includes('e.g.')) continue;
      const { counts } = new Grader({ segmenter }).grade(text, { opaque });
      assert.equal(counts.sentences, sentences, source);
    }
  }
});

test('the default, plugin and asynchronous paths agree', async () => {
  const { text, opaque } = read(
    'The `very.really()` helper was quickly reviewed.\n\nWe `utilize` it, but `a. B` and other things were sent to `x`.'
  );
  const expected = grade(text, { opaque });
  assert.ok(expected.issues.length > 1);
  const plugins = new Grader({ plugins: defaultPlugins });
  assert.deepEqual(plugins.grade(text, { opaque }), expected);
  assert.deepEqual(await plugins.gradeAsync(text, { opaque }), expected);
  const core = new CoreGrader({ languages: [enUS] });
  assert.deepEqual(core.grade(text, { opaque }), expected);

  const seen: string[] = [];
  const words = definePlugin<{ hit: null }>()({
    name: 'words',
    mode: 'async',
    scope: 'word',
    async run({ text, range }) {
      seen.push(text);
      return text === 'We' ? [{ type: 'hit', range }] : [];
    },
  });
  const mixed = new Grader({ plugins: [passive(), words] });
  const promise = mixed.gradeAsync(text, { opaque });
  opaque.length = 0; // The caller may reuse its array.
  const { issues } = await promise;
  assert.deepEqual(
    issues.map(({ type }) => type),
    ['english.passive', 'words.hit', 'english.passive']
  );
  // Word plugins never receive opaque text.
  assert.ok(!seen.some((word) => /utilize|very|^x$/.test(word)));
});

test('document plugins read the original text but cannot flag inside a range', () => {
  const marks = definePlugin<{ mark: null }>()({
    name: 'marks',
    mode: 'sync',
    scope: 'document',
    run: ({ text }) =>
      Array.from(text.matchAll(/!/g), ({ index }) => ({
        type: 'mark' as const,
        range: { start: index, end: index + 1 },
      })),
  });
  const { text, opaque } = read('Use `!a` now!');
  const { issues, score } = new Grader({
    plugins: [marks],
    scoring: { document: ({ issues }) => 1 + issues.length },
  }).grade(text, { opaque });
  assert.deepEqual(issues, [
    { type: 'marks.mark', range: { start: 10, end: 11 } },
  ]);
  assert.equal(score, 2);
});

test('a splitter that divides a placeholder still yields one word', () => {
  const { text, opaque } = read('a `code` b');
  const letters = new Grader({
    plugins: [],
    segmenter: (source) => [
      {
        start: 0,
        end: source.length,
        words: Array.from(source.matchAll(/\S/g), ({ index }) => ({
          start: index,
          end: index + 1,
        })),
      },
    ],
  });
  assert.equal(letters.grade(text, { opaque }).counts.words, 3);
});

test('an empty list matches plain grading and invalid ranges throw', () => {
  const text = 'We 😀 left.';
  assert.deepEqual(grade(text, { opaque: [] }), grade(text));
  for (const opaque of [
    [{ start: 1, end: 1 }],
    [{ start: 0, end: 99 }],
    [{ start: 3, end: 4 }],
    [
      { start: 6, end: 10 },
      { start: 0, end: 2 },
    ],
    [
      { start: 0, end: 5 },
      { start: 3, end: 6 },
    ],
  ])
    assert.throws(() => grade(text, { opaque }), RangeError);
  // @ts-expect-error Ranges must be in an array.
  assert.throws(() => grade(text, { opaque: 'We' }), TypeError);
});

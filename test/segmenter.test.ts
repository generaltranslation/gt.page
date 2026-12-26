import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en';
import * as bundle from 'gt-grader';
import type { Segmenter, SentenceSpan, WordSpan } from 'gt-grader';
import * as standalone from '../dist/grade.ts';

const builds = [bundle, standalone];

test('intl uses native sentence and word boundaries without changing the grading language', () => {
  const text = 'Dr. Lee’s co-op was quickly reviewed.';
  const sentences = new Intl.Segmenter('en-US', { granularity: 'sentence' });
  const words = new Intl.Segmenter('en-US', { granularity: 'word' });
  for (const { Grader, grade } of builds) {
    const grader = new Grader({ segmenter: 'intl' });
    const result = grader.grade(text);
    assert.equal(result.sentences, [...sentences.segment(text)].length);
    assert.equal(
      result.words,
      [...words.segment(text)].filter((w) => w.isWordLike).length
    );
    assert.notEqual(result.words, grade(text).words);
    assert.deepEqual(result.issues, grade(text).issues);
    assert.deepEqual(result, grade(text, { segmenter: 'intl' }));
    assert.deepEqual(
      grader.grade('It’s been written.'),
      grade('It’s been written.')
    );
    assert.deepEqual(grader.grade('1️⃣\r\nGo\u2028Now'), grade('Go\nNow'));
    assert.deepEqual(grader.grade(text), result);
    assert.deepEqual(
      grade(text, { locale: 'fr', segmenter: 'intl' }),
      grade(text, { locale: 'fr' })
    );
  }
});

test('a custom segmenter controls scoring, difficulty ranges and detector counts', () => {
  const prefix = '🙂 Cafe\u0301.\r\n  ';
  const body = 'Go. '.repeat(50).trimEnd();
  const text = prefix + body + '  ';
  for (const { Grader, grade } of builds) {
    let calls = 0;
    const segmenter: Segmenter = function* (input, locale) {
      calls++;
      assert.equal(input, text);
      assert.equal(locale, 'en-GB');
      const start = prefix.length;
      function* words(): Iterable<WordSpan> {
        for (const match of input.matchAll(/Go/g)) {
          yield { start: match.index, end: match.index + 2 };
        }
      }
      yield { start, end: start + body.length, words: words() };
    };
    const grader = new Grader({
      locale: 'en-gb',
      segmenter,
      detectors: [
        (_, context) => {
          assert.equal(context.sentences, 1);
          assert.equal(context.words, 50);
          assert.equal(context.letters, 104);
          assert.equal(context.score, grade('Go '.repeat(50)).score);
          return { type: 'prefix', start: 0, end: prefix.length };
        },
      ],
    });
    const result = grader.grade(text);
    assert.equal(calls, 1);
    assert.ok(result.score > grade(text).score);
    assert.deepEqual(result.issues, [
      { type: 'prefix', start: 0, end: prefix.length },
      {
        type: 'hard',
        start: prefix.length,
        end: prefix.length + body.length,
      },
    ]);
  }
});

test('word forms can be omitted or supplied without changing original UTF-16 highlights', () => {
  for (const { grade } of builds) {
    for (const head of ['IT’S', 'It’\u2060s', 'X', '𐐀s']) {
      const text = head + ' QUICKLY reviewed.';
      const words = Object.freeze([
        Object.freeze({
          start: 0,
          end: head.length,
          form: head.includes('’') ? undefined : "it's",
        }),
        { start: head.length + 1, end: head.length + 8 },
        { start: head.length + 9, end: text.length - 1 },
      ]);
      const sentence: SentenceSpan = Object.freeze({
        start: 0,
        end: text.length,
        words,
      });
      const result = grade(text, { segmenter: () => [sentence] });
      assert.deepEqual(result.issues, [
        {
          type: 'passive',
          start: head.includes('’') ? 2 : 0,
          end: text.length - 1,
        },
        { type: 'adverb', start: head.length + 1, end: head.length + 8 },
      ]);
    }
  }
});

test('a custom segmenter runs for empty input, skips wordless spans and can replace non-English defaults', () => {
  for (const { Grader, grade } of builds) {
    const calls: string[] = [];
    const grader = new Grader({
      segmenter: (text) => {
        calls.push(text);
        if (!text) return [];
        return [{ start: 0, end: text.length, words: [] }];
      },
    });
    assert.deepEqual(grader.grade(''), grade(''));
    assert.deepEqual(grader.grade('abc'), { ...grade(''), letters: 3 });
    assert.deepEqual(calls, ['', 'abc']);
    const result = grade('It was quickly re-written.', {
      locale: 'es',
      segmenter: segment,
    });
    assert.equal(result.words, 4);
    assert.deepEqual(result.issues, []);
  }
});

test('invalid strategies, malformed results and unordered or split ranges throw', () => {
  const text = '🙂 ab';
  const word = { start: 3, end: 5 };
  const sentence = { start: 0, end: 5, words: [word] };
  for (const { Grader, grade } of builds) {
    assert.throws(
      () => new Grader({ segmenter: 'other' as 'intl' }),
      TypeError
    );
    for (const result of [
      null,
      '',
      Promise.resolve([]),
      [word],
      [{ ...sentence, words: null }],
      ...['', ' ', null, 1].map((form) => [
        { ...sentence, words: [{ ...word, form }] },
      ]),
    ]) {
      assert.throws(
        () => grade(text, { segmenter: (() => result) as Segmenter }),
        TypeError
      );
    }
    for (const spans of [
      [sentence, sentence],
      [{ ...sentence, start: 1 }],
      [{ ...sentence, end: 6 }],
      [{ ...sentence, start: 4 }],
      [{ ...sentence, end: 4 }],
      [{ ...sentence, words: [word, word] }],
      ...[
        [-1, 2],
        [0, 1],
        [1, 2],
        [3, 3],
        [4, 3],
        [3.5, 5],
      ].map(([start, end]) => [{ ...sentence, words: [{ start, end }] }]),
    ]) {
      assert.throws(() => grade(text, { segmenter: () => spans }), RangeError);
    }
    const failure = new Error('failed to segment');
    const grader = new Grader({
      segmenter: (text) => {
        if (!text) throw failure;
        return segment(text);
      },
    });
    assert.throws(
      () => grader.grade(''),
      (error) => error === failure
    );
    assert.deepEqual(grader.grade('Next.'), grade('Next.'));
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade, type Detector, type IssueType } from 'gt-grader';
import { Grader as Standalone } from '../dist/grade.ts';

test('each built-in can run alone or be disabled without changing other findings', () => {
  const text = [
    'Basically, we probably made a decision. She walked slowly.',
    'It was very carefully reviewed. It is not uncommon to utilize one.',
    'The administration proposed a comprehensive decentralization strategy for interdisciplinary communication in schools.',
    'The university administration is considering the implementation of a comprehensive decentralization strategy for interdisciplinary communication and international collaboration.',
  ].join(' ');
  const all = grade(text);
  assert.deepEqual(new Grader().grade(text), all);
  const types = new Set(all.issues.map(({ type }) => type));
  assert.equal(types.size, 11);
  for (const type of types) {
    assert.deepEqual(new Grader({ builtIns: [type] }).grade(text), {
      ...all,
      issues: all.issues.filter((issue) => issue.type === type),
    });
    assert.deepEqual(new Grader({ builtIns: { [type]: false } }).grade(text), {
      ...all,
      issues: all.issues.filter((issue) => issue.type !== type),
    });
  }
  for (const builtIns of [false, []] as const) {
    assert.deepEqual(new Grader({ builtIns }).grade(text), {
      ...all,
      issues: [],
    });
  }
});

test('detectors see the original document once and merge with built-ins in offset order', () => {
  const text = '🙂 Cafe\u0301. Quickly, we left.';
  const base = grade(text);
  let calls = 0;
  const scan: Detector = function* (input, context) {
    calls++;
    assert.equal(input, text);
    assert.equal(context.locale, 'en-US');
    assert.equal(context.target, 'NORMAL');
    for (const key of ['letters', 'words', 'sentences', 'score'] as const) {
      assert.equal(context[key], base[key]);
    }
    yield {
      type: 'opening',
      start: input.indexOf('Quickly'),
      end: input.length,
    };
    yield { type: 'symbol', start: 0, end: 2 };
  };
  const name = Object.freeze({
    type: 'brand',
    start: 3,
    end: 8,
    text: 'Cafe\u0301',
  });
  const detectors = [scan, () => name];
  const expected = {
    ...base,
    issues: [
      { type: 'symbol', start: 0, end: 2 },
      { type: 'brand', start: 3, end: 8 },
      { type: 'opening', start: 10, end: text.length },
      { type: 'adverb', start: 10, end: 17 },
    ],
  };
  assert.deepEqual(new Grader({ detectors }).grade(text), expected);
  assert.deepEqual(new Standalone({ detectors }).grade(text), expected);
  assert.equal(calls, 2);
});

test('custom checks work without words and reusable graders keep independent settings', () => {
  const calls: string[] = [];
  const detectors: Detector[] = [
    (text, { locale, target }) => {
      calls.push(locale + '/' + target);
      if (text === '?!') return [{ type: 'tone', start: 0, end: 2 }];
    },
  ];
  const grader = new Grader({
    builtIns: false,
    detectors,
    locale: 'es-mx',
    target: 'TECHNICAL',
  });
  detectors.length = 0;
  const first = grader.grade('?!');
  assert.deepEqual(first.issues, [{ type: 'tone', start: 0, end: 2 }]);
  assert.deepEqual(grader.grade('Hola.').issues, []);
  assert.deepEqual(grader.grade('?!'), first);
  assert.deepEqual(calls, Array(3).fill('es-MX/TECHNICAL'));
  assert.deepEqual(new Grader().grade('?!').issues, []);
});

test('unknown built-ins, malformed issues and split surrogate pairs are rejected', () => {
  const bad = 'constructor' as IssueType;
  assert.throws(() => new Grader({ builtIns: [bad] }));
  assert.throws(() => new Grader({ builtIns: { [bad]: false } }));
  for (const [start, end] of [
    [-1, 2],
    [0, 4],
    [2, 2],
    [3, 2],
    [0, 2.5],
    [1, 3],
    [0, 1],
  ]) {
    const grader = new Grader({
      detectors: [() => ({ type: 'x', start, end })],
    });
    assert.throws(() => grader.grade('🙂!'));
  }
  for (const result of [
    { start: 0, end: 1 },
    [{ type: 7, start: 0, end: 1 }],
  ]) {
    const detector = (() => result) as unknown as Detector;
    assert.throws(() => new Grader({ detectors: [detector] }).grade('A'));
  }
});

test('detector errors reach the caller and leave the next call unaffected', () => {
  const failure = new Error('detector failed');
  const grader = new Grader({
    detectors: [
      (text) => {
        if (text === 'Fail.') throw failure;
        return [];
      },
    ],
  });
  assert.throws(
    () => grader.grade('Fail.'),
    (error) => error === failure
  );
  assert.deepEqual(
    grader.grade('We arrived early.'),
    grade('We arrived early.')
  );
});

test('a custom-only grader and the one-call API share typed, ordered results', () => {
  const first: Detector<'first'> = (text, context) => {
    assert.equal(context.locale, 'de-DE');
    assert.ok(Object.isFrozen(context));
    return { type: 'first', start: 0, end: text.length };
  };
  const second: Detector<'second'> = (text) => ({
    type: 'second',
    start: 0,
    end: text.length,
  });
  const options = {
    locale: 'de-de',
    builtIns: false,
    detectors: [first, second],
  };
  const text = 'Etwas '.repeat(90).trim();
  const result = new Grader(options).grade(text);
  assert.deepEqual(result, grade(text, options));
  assert.deepEqual(result, new Standalone(options).grade(text));
  const names: (IssueType | 'first' | 'second')[] = result.issues.map(
    (issue) => issue.type
  );
  assert.deepEqual(names, ['first', 'second']);
  assert.equal(result.score, grade(text, { locale: 'de-DE' }).score);
});

test('an omitted phrase or degree check cannot expose a new adverb', () => {
  const text = 'Generally speaking, we probably work extremely slowly.';
  const grader = new Grader({ builtIns: ['adverb'] });
  const { issues } = grader.grade(text);
  assert.deepEqual(
    issues.map(({ start, end }) => text.slice(start, end)),
    ['slowly']
  );
});

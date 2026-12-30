import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expectedIssues,
  loadDev,
  parseCorpus,
  requireDisjoint,
  type Example,
} from '../benchmark/corpus.ts';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { Grader, grade } from 'gt-grader';
import { withDifficulty } from './difficulty.ts';
import { aggregate, evaluate } from '../benchmark/score.ts';

const row: Example = {
  id: 'repeated',
  locale: 'en-US',
  group: 'contract',
  text: '🙂 Slowly. Slowly.',
  check: ['adverb'],
  issues: [{ type: 'adverb', match: 'Slowly', occurrence: 2 }],
};

test('the evaluator requires exact original offsets for each checked type', () => {
  const expected = expectedIssues(row);
  assert.deepEqual(expected, [{ type: 'adverb', start: 11, end: 17 }]);
  const issue = {
    type: 'english.adverb' as const,
    range: { start: 11, end: 17 },
  };
  const analyze = () => ({
    score: 2,
    counts: { letters: 12, words: 2, sentences: 2 },
    issues: [issue],
  });
  const pass = evaluate(row, analyze, () => []);
  const extra = evaluate(
    row,
    () => ({
      ...analyze(),
      issues: [{ type: 'english.adverb', range: { start: 3, end: 9 } }, issue],
    }),
    () => []
  );
  assert.deepEqual(pass.failures, []);
  assert.equal(extra.failures[0]?.check, 'issues');
  assert.deepEqual(aggregate([pass, extra]), {
    passed: 1,
    total: 2,
    groups: { contract: { passed: 1, total: 2 } },
  });
});

test('malformed or ambiguous labels fail before evaluation', () => {
  for (const change of [
    { locale: 'en' },
    { check: ['unknown'] },
    { check: [] },
    { issues: undefined },
    { words: -1 },
    { unrecognized: 0 },
    { issues: [{ type: 'adverb', match: 'Slowly', occurrence: 3 }] },
    { issues: [{ type: 'passive', match: 'Slowly' }] },
    { segments: ['Slowly.'] },
    { equivalent: row.text },
    { text: '\ud800' },
  ]) {
    assert.throws(() => parseCorpus(JSON.stringify({ ...row, ...change })));
  }
  const composed = {
    ...row,
    text: 'Café',
    check: undefined,
    issues: undefined,
    words: 1,
  };
  const variant = { ...composed, id: 'variation', text: 'Cafe\u0301' };
  assert.throws(() =>
    parseCorpus(JSON.stringify(composed) + '\n' + JSON.stringify(variant))
  );
  assert.throws(() =>
    requireDisjoint(
      [composed],
      [{ ...variant, text: 'Different', harder: variant.text }]
    )
  );
  assert.throws(() =>
    requireDisjoint([composed], [{ ...composed, text: 'Something else' }])
  );
});

test('a tied or reversed rewrite fails even when counts match', () => {
  const example: Example = {
    id: 'rank',
    group: 'contract',
    locale: 'en-US',
    text: 'One',
    words: 1,
    harder: 'Two',
  };
  const analyze = () => ({
    score: 2,
    counts: { letters: 3, words: 1, sentences: 1 },
    issues: [],
  });
  assert.equal(
    evaluate(example, analyze, () => []).failures[0]?.check,
    'harder'
  );
});

test('core with enUS matches the bundled grader on all inputs and thresholds', () => {
  const english = new CoreGrader({ languages: [enUS] });
  const pairs = [
    { hard: 10, veryHard: 14 },
    { hard: 7, veryHard: 10 },
    { hard: 12, veryHard: 18 },
  ].map((thresholds) => {
    const plugins = withDifficulty(thresholds);
    return {
      bundle: new Grader({ plugins }),
      core: new CoreGrader({ languages: [enUS], plugins }),
    };
  });
  for (const row of loadDev().rows) {
    for (const text of [row.text, row.equivalent, row.harder]) {
      if (text === undefined) continue;
      const reference = grade(text);
      assert.deepEqual(english.grade(text), reference, row.id);
      assert.deepEqual(pairs[0].bundle.grade(text), reference, row.id);
      for (const { bundle, core } of pairs) {
        assert.deepEqual(bundle.grade(text), core.grade(text), row.id);
      }
    }
  }
});

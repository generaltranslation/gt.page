import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';
import {
  checkRules,
  selectRules,
  ruleNames,
  type RuleIssue,
  type RuleType,
} from '@gt-grader/en/rules';
import { adverb } from '@gt-grader/en/rules/adverb';
import { complex } from '@gt-grader/en/rules/complex';
import { filler } from '@gt-grader/en/rules/filler';
import { hiddenAction } from '@gt-grader/en/rules/hiddenAction';
import { intensifier } from '@gt-grader/en/rules/intensifier';
import { negativeOrIndirect } from '@gt-grader/en/rules/negativeOrIndirect';
import { passive } from '@gt-grader/en/rules/passive';
import { qualifier } from '@gt-grader/en/rules/qualifier';
import { weakVerbUse } from '@gt-grader/en/rules/weakVerbUse';

test('individual rules match the combined checks for each type', () => {
  const rules = {
    passive,
    hiddenAction,
    weakVerbUse,
    qualifier,
    filler,
    complex,
    negativeOrIndirect,
    intensifier,
    adverb,
  };
  assert.ok(Object.isFrozen(ruleNames));
  assert.deepEqual(ruleNames, Object.keys(rules));
  const text =
    'Basically, we probably made a decision. She ran quickly. It was very carefully reviewed. It is not uncommon to utilize one.';
  const sentences = segment(text);
  const all = sentences.flatMap((sentence) => checkRules(text, sentence));
  for (const type of ruleNames) {
    const expected = all.filter((issue) => issue.type === type);
    assert.ok(expected.length, type);
    const direct = sentences.flatMap<RuleIssue<RuleType>>((sentence) =>
      rules[type](text, sentence)
    );
    assert.deepEqual(direct, expected, type);
  }
});

test('standalone and selected detectors preserve document offsets and ordering', () => {
  const text = '🙂 Go. It’s been quickly reviewed.';
  const sentence = segment(text)[1];
  const issues: RuleIssue<RuleType>[] = checkRules(text, sentence);
  assert.deepEqual(
    issues.map(({ type, start, end }) => [type, text.slice(start, end)]),
    [
      ['passive', '’s been quickly reviewed'],
      ['adverb', 'quickly'],
    ]
  );
  const selected: RuleIssue<'passive'>[] = passive(text, sentence);
  assert.deepEqual(adverb(text, sentence), [issues[1]]);
  assert.deepEqual(selected, [issues[0]]);
});

test('a reusable rule selection respects punctuation and phrase boundaries', () => {
  const text = 'We made, a decision. Generally speaking, we made a decision.';
  const check = selectRules(new Set(['adverb', 'hiddenAction']));
  assert.ok(check);
  const issues: RuleIssue<RuleType>[] = [];
  for (const sentence of segment(text)) check(text, sentence, issues);
  assert.deepEqual(issues, [
    {
      type: 'hiddenAction',
      start: text.indexOf('made a decision'),
      end: text.length - 1,
    },
  ]);
  assert.equal(selectRules(new Set()), undefined);
});

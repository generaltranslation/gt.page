import assert from 'node:assert/strict';
import { enUS, issueLabels } from '@gt-grader/en';
import {
  normalizeWord,
  segment,
  type Sentence,
  type Word,
} from '@gt-grader/en/segmenter';

const text = 'The photon was detected because the sensor worked.';
const [sentence]: Sentence[] = segment(text);
assert.ok(sentence);
assert.equal(enUS.locale, 'en-US');
assert.equal(issueLabels['english.passive'], 'Passive voice');
assert.equal(issueLabels['difficulty.hard'], 'Hard to read');
assert.deepEqual(enUS.segmenter(text), [sentence]);
assert.equal(normalizeWord('CAN’T'), "can't");
const words: Word[] = sentence.words;
assert.equal(enUS.scoring.adjustments(text, words).sentenceCost, 3);
export const issues = enUS.rules.passive(text, sentence);
assert.deepEqual(issues, [{ type: 'english.passive', start: 11, end: 23 }]);
const type: 'english.passive' = issues[0]!.type;
assert.equal(issueLabels[type], 'Passive voice');
const ruleNames = Object.keys(enUS.rules);
assert.deepEqual(
  new Set(ruleNames),
  new Set([
    'passive',
    'adverb',
    'complex',
    'filler',
    'hiddenAction',
    'intensifier',
    'negativeOrIndirect',
    'qualifier',
    'weakVerbUse',
  ])
);
for (const [name, rule] of Object.entries(enUS.rules)) {
  for (const issue of rule(text, sentence)) {
    assert.equal(issue.type, `english.${name}`);
    assert.ok(issueLabels[issue.type]);
  }
}

await assert.rejects(
  // @ts-expect-error The matcher collection is available via enUS.rules.
  import('@gt-grader/en/rules'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
);
await assert.rejects(
  // @ts-expect-error The scoring adjustments are available via enUS.scoring.
  import('@gt-grader/en/scoring'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
);
for (const path of [
  'normalization',
  'words',
  'vowels',
  'syntax',
  'terminology',
  'vocabulary',
  'rules/run',
  'usage',
  'usage/run',
  ...ruleNames.map((name) => 'rules/' + name),
  ...ruleNames.map((name) => 'usage/' + name),
]) {
  await assert.rejects(
    import('@gt-grader/en/' + path),
    { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
    path
  );
}

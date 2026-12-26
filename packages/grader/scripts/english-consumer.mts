import assert from 'node:assert/strict';
import { segment as rootSegment } from '@gt-grader/en';
import { checkRules, ruleNames } from '@gt-grader/en/rules';
import { passive } from '@gt-grader/en/rules/passive';
import { englishScoring } from '@gt-grader/en/scoring';
import { normalizeWord, segment, type Sentence } from '@gt-grader/en/segmenter';

const text = 'The photon was detected because the sensor worked.';
const [sentence]: Sentence[] = segment(text);
assert.equal(rootSegment, segment);
assert.equal(normalizeWord('CAN’T'), "can't");
assert.equal(englishScoring(text, sentence.words).sentenceCost, 3);
assert.deepEqual(passive(text, sentence), [
  { type: 'passive', start: 11, end: 23 },
]);

const issues = checkRules(text, sentence);
assert.equal(new Set(ruleNames).size, 9);
for (const name of ruleNames) {
  const rule = await import('@gt-grader/en/rules/' + name);
  assert.deepEqual(
    rule[name](text, sentence),
    issues.filter((issue) => issue.type === name),
    name
  );
}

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
  ...ruleNames.map((name) => 'usage/' + name),
]) {
  await assert.rejects(
    import('@gt-grader/en/' + path),
    { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
    path
  );
}

import assert from 'node:assert/strict';
import test from 'node:test';
import * as bundle from 'gt-grader';
import * as standalone from '../dist/grade.ts';

test('both builds expose the same immutable en-US labels alongside stable codes', () => {
  assert.deepEqual(bundle.issueLabels, standalone.issueLabels);
  for (const { grade, issueLabels } of [bundle, standalone]) {
    assert.ok(Object.isFrozen(issueLabels));
    const text = 'It was quickly reviewed.';
    const { issues } = grade(text);
    assert.deepEqual(
      issues.map(({ type, start, end }) => [
        type,
        issueLabels[type],
        text.slice(start, end),
      ]),
      [
        ['passive', 'Passive voice', 'was quickly reviewed'],
        ['adverb', 'Adverb', 'quickly'],
      ]
    );
  }
});

test('validation messages preserve detector names literally for any input locale', () => {
  const name = 'check $& {name}';
  for (const { grade } of [bundle, standalone]) {
    assert.throws(() => grade('', { locale: 'en_US' }), {
      name: 'RangeError',
      message: 'Invalid locale',
    });
    assert.throws(() => grade('', { builtIns: [name as bundle.IssueType] }), {
      name: 'RangeError',
      message: 'Unknown built-in detector: check $& {name}',
    });
    assert.throws(
      () =>
        grade('', {
          locale: 'fr',
          detectors: [() => ({ type: name, start: 0, end: 1 })],
        }),
      {
        name: 'RangeError',
        message: 'Invalid UTF-16 range for check $& {name}',
      }
    );
  }
});

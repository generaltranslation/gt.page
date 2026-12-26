import assert from 'node:assert/strict';
import test from 'node:test';
import { grade, type IssueType } from '../dist/index.js';
import { segment } from '../src/segment.ts';

function phrases(text: string, type: IssueType) {
  return grade(text)
    .issues.filter((issue) => issue.type === type)
    .map(({ start, end }) => text.slice(start, end));
}

test('distinguishes time and measurement continuations from new clauses', () => {
  const parts = [
    'Bring 3 tbsp. of oil at 9 p.m. Friday.',
    'We leave at 7 a.m.',
    'Saturday looks clear.',
    'Take 2 tbsp.',
    'Mix well.',
  ];
  const text = parts.join(' ');
  assert.deepEqual(
    segment(text).map(({ start, end }) => text.slice(start, end)),
    parts
  );
});

test('dialogue tags can include a title or first-person speaker', () => {
  const text = '“Go!” Dr. Li called. “Why?” I asked. “Now!” Dr. Li ran.';
  assert.deepEqual(
    segment(text).map(({ start, end }) => text.slice(start, end)),
    ['“Go!” Dr. Li called.', '“Why?” I asked.', '“Now!”', 'Dr. Li ran.']
  );
});

test('dotted email users and decomposed domains preserve word boundaries', () => {
  for (const text of [
    'Ask sam.dev@café.org. Check café.org. Sign in.',
    'Ask sam.dev@cafe\u0301.org. Check cafe\u0301.org. Sign in.',
  ]) {
    assert.equal(grade(text).words, 6);
    assert.equal(grade(text).sentences, 3);
  }
});

test('contracted auxiliaries do not absorb the subject or lose Unicode offsets', () => {
  const text =
    '🔔 Noe\u0308l’s been welcomed. We’ve both been advised. They weren’t warned. Noe\u0308l’s trained dog stayed.';
  assert.deepEqual(phrases(text, 'passive'), [
    '’s been welcomed',
    '’ve both been advised',
    'weren’t warned',
  ]);
  assert.deepEqual(phrases('We nai\u0308vely agreed.', 'adverb'), [
    'nai\u0308vely',
  ]);
});

test('descriptions differ from actions with agents and progressive auxiliaries', () => {
  const text =
    'He was warmhearted. The room was unheated. The road was being striped. The door was unlocked by a guard.';
  assert.deepEqual(phrases(text, 'passive'), [
    'was being striped',
    'was unlocked',
  ]);
});

test('flat adverbs and frequency words need an action in context', () => {
  const text =
    'The hard floor was very hard. They pressed hard on it. A fast car moved fast. The monthly bill arrives monthly by mail.';
  assert.deepEqual(phrases(text, 'adverb'), ['hard', 'fast', 'monthly']);
  assert.deepEqual(
    phrases('It was a fast run. We start a fast.', 'adverb'),
    []
  );
});

test('negations keep their role in passive phrases without adverb warnings', () => {
  const text =
    'Never auto-redirect a visitor. Do not scroll quickly. The link was never sent.';
  assert.deepEqual(phrases(text, 'adverb'), ['quickly']);
  assert.deepEqual(phrases(text, 'passive'), ['was never sent']);
});

test('an action noun can modify the actual object', () => {
  const text = 'We made a payment schedule. We made a payment on Friday.';
  assert.deepEqual(phrases(text, 'hiddenAction'), ['made a payment']);
});

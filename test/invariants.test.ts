import assert from 'node:assert/strict';
import test from 'node:test';
import { readability } from '../dist/index.js';
import { readability as standalone } from '../dist/readability.ts';

const options = [
  undefined,
  Object.freeze({ locale: 'en-US', target: 'NORMAL' }),
  Object.freeze({ target: 'ACCESSIBLE' }),
  Object.freeze({ target: 'TECHNICAL' }),
] as const;

function check(text: string, settings?: (typeof options)[number]) {
  const result = readability(text, settings);
  const snapshot = structuredClone(result);
  assert.deepEqual(readability(text, settings), snapshot);
  assert.deepEqual(standalone(text, settings), snapshot);
  assert.deepEqual(result, snapshot);

  const { words, letters, sentences, score, issues } = result;
  assert.deepEqual(Object.keys(result).sort(), [
    'issues',
    'letters',
    'score',
    'sentences',
    'words',
  ]);
  assert.ok(Number.isSafeInteger(words) && words >= 0);
  assert.ok(Number.isSafeInteger(sentences) && sentences >= 0);
  assert.equal(letters, text.normalize('NFC').match(/\p{L}/gu)?.length ?? 0);
  assert.ok(
    Number.isFinite(score) &&
      (words === 0 ? score === 0 : score >= 1 && score <= 18)
  );
  assert.ok(Array.isArray(issues));
  let previousStart = 0;
  for (const issue of issues) {
    const { type, start, end } = issue;
    assert.deepEqual(Object.keys(issue).sort(), ['end', 'start', 'type']);
    assert.equal(typeof type, 'string');
    assert.ok(Number.isInteger(start) && Number.isInteger(end));
    assert.ok(previousStart <= start && start < end && end <= text.length);
    // A code point starting one unit before a boundary must not straddle it.
    for (const offset of [start, end]) {
      assert.ok((text.codePointAt(offset - 1) ?? 0) <= 0xffff);
    }
    previousStart = start;
  }
  return result;
}

test('both builds handle empty input, malformed UTF-16 and long runs', () => {
  for (const text of [
    '',
    '\0\t\r\n\u00a0',
    '?!…—👩‍🔬',
    '\u0301\u0308',
    '\ud800x\udc00',
    'a'.repeat(8192),
    '!?'.repeat(4096),
  ]) {
    check(text);
  }
});

test('canonical forms have the same counts and score', () => {
  const text = '𐐀 Café.\r\nZoë sent a résumé to Åsa.';
  const composed = check(text);
  const decomposed = check(text.normalize('NFD'));
  for (const key of ['words', 'letters', 'sentences', 'score'] as const) {
    assert.equal(composed[key], decomposed[key], key);
  }
});

test('findings point into each occurrence in the original UTF-16 text', () => {
  const sentence = 'The form was quickly reviewed by Kim.';
  const prefix = '📝 Cafe\u0301.\r\n';
  const text = prefix + sentence + '\n\n' + sentence;
  const reference = check(sentence).issues;
  assert.ok(reference.length > 0);
  const { issues } = check(text);
  for (const offset of [prefix.length, text.lastIndexOf(sentence)]) {
    assert.ok(
      reference.some(({ start, end, type }) =>
        issues.some(
          (issue) =>
            issue.start === offset + start &&
            issue.end === offset + end &&
            issue.type === type
        )
      )
    );
  }
});

test('seeded mixtures of Unicode, whitespace and punctuation satisfy the contract', () => {
  const fragments = [
    'word',
    'quickly',
    'was reviewed',
    '3.14',
    'Dr.',
    'don’t',
    'co-op',
    'e\u0301',
    '\u0308',
    '東京',
    'α',
    '𐐀',
    '🧑‍💻',
    '\u200b',
    '\u202e',
    '\n',
    '\r\n',
    '\t',
    ' ',
    '\u00a0',
    '!',
    '?!',
    '...',
    '—',
    '“',
    '”',
    '\0',
    '\ud800',
    '\udc00',
  ];
  let seed = 0x51ed;
  function pick(limit: number) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed >>> 16) % limit;
  }
  for (let i = 0; i < 64; i++) {
    const text = Array.from(
      { length: 1 + pick(32) },
      () => fragments[pick(fragments.length)]
    ).join('');
    check(text, options[i % options.length]);
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readability,
  type IssueType,
  type ReadabilityOptions,
} from '../dist/index.js';
import { readability as standalone } from '../dist/readability.ts';

function findings(text: string, type: IssueType) {
  return readability(text)
    .issues.filter((issue) => issue.type === type)
    .map((issue) => text.slice(issue.start, issue.end));
}

test('only en-US is supported and explicit defaults match the one-argument API', () => {
  const text = 'A short note.';
  assert.deepEqual(
    readability(text),
    readability(text, { locale: 'en-US', target: 'NORMAL' })
  );
  for (const bad of [
    { locale: 'en-GB' },
    { locale: 'fr' },
    { target: 'constructor' },
    { target: 'casual' },
  ]) {
    for (const fn of [readability, standalone])
      assert.throws(() => fn(text, bad as ReadabilityOptions), RangeError);
  }
});

test('punctuation and emoji alone do not add words, sentences or grade', () => {
  for (const text of ['', '— --- \t…\n', '🛠️\r\n👩‍🚀 1️⃣']) {
    assert.deepEqual(readability(text), {
      score: 0,
      words: 0,
      letters: 0,
      sentences: 0,
      issues: [],
    });
  }
});

test('keeps clauses before ellipses and runs of punctuation', () => {
  const text = 'Please wait... Really?! Come in!!!';
  const { words, letters, sentences } = readability(text);
  assert.deepEqual(
    { words, letters, sentences },
    { words: 5, letters: 22, sentences: 3 }
  );
  assert.equal(readability('Please wait… just a moment.').sentences, 1);
  assert.equal(readability('One.\r\nTwo\u2028Three\u2029Four').sentences, 4);
});

test('names, references, decimals and dialogue stay together', () => {
  const text = 'Mr. D. R. Lee paid $3.50. “That’s it?” she asked.';
  assert.equal(readability(text).sentences, 2);
  assert.equal(
    readability('See Fig. 4.2 on p. 8. We left at 6 p.m. It was dark.')
      .sentences,
    3
  );
  const web =
    'Email me at sam.test+work@example.org. See https://example.org/q?a=2.3&b=5.';
  assert.equal(readability(web).words, 6);
  assert.equal(readability(web).sentences, 2);
});

test('Unicode contractions and compounds keep their original offsets', () => {
  const text = '👩‍🚀 Zoe\u0308’s résumé was quickly reviewed.';
  assert.equal(readability(text).letters, 28);
  assert.equal(readability(text).words, 5);
  assert.deepEqual(findings(text, 'passive'), ['was quickly reviewed']);
  assert.deepEqual(findings(text, 'adverb'), ['quickly']);
  assert.equal(
    readability('She won’t object to re-entering the co‑op.').words,
    7
  );
});

test('passives span auxiliary chains, exclude linking adjectives and active verbs', () => {
  const text =
    'The parcel will be sent. The forms should have been signed. Ted was red. Her name was Mildred. Dad has taken the dog.';
  assert.deepEqual(findings(text, 'passive'), [
    'will be sent',
    'should have been signed',
  ]);
  assert.deepEqual(
    findings('The family was friendly. Only one child gave a reply.', 'adverb'),
    []
  );
  assert.deepEqual(findings('She was. Signed by a friend.', 'passive'), []);
});

test('sentence thresholds affect only difficulty issues and keep terminal punctuation', () => {
  const text =
    'The agency responsible for the regional project will evaluate every application before its next scheduled meeting.';
  const normal = readability(text);
  const technical = readability(text, { target: 'TECHNICAL' });
  assert.equal(normal.score, technical.score);
  assert.deepEqual(findings(text, 'hard'), [text]);
  assert.deepEqual(
    technical.issues,
    normal.issues.filter((issue) => issue.type !== 'hard')
  );
  assert.equal(readability(text + '\n' + text).score, normal.score);
});

test('long input retains findings beyond the first two thousand characters', () => {
  const text = 'The map and the key '.repeat(150) + 'were found by Sam.';
  const result = readability(text);
  assert.equal(result.score, 18);
  assert.deepEqual(findings(text, 'passive'), ['were found']);
  assert.deepEqual(findings(text, 'veryHard'), [text]);
  assert.deepEqual(standalone(text), result);
});

test('sentence length and vocabulary can each increase difficulty', () => {
  const short = 'We pack the bags. We lock the door. We walk to the bus.';
  const joined = 'We pack the bags, lock the door, and walk to the bus.';
  assert.ok(readability(short).score < readability(joined).score);
  assert.ok(
    readability('We changed the plan.').score <
      readability('We modified the arrangement.').score
  );
});

test('modifiers are interpreted in their surrounding phrase', () => {
  const text = 'That very day we saw a very small owl.';
  const degree = readability(text).issues.filter(
    (issue) => issue.type === 'intensifier'
  );
  assert.deepEqual(degree, [
    {
      type: 'intensifier',
      start: text.lastIndexOf('very'),
      end: text.lastIndexOf('very') + 4,
    },
  ]);
  assert.deepEqual(
    findings(
      'The plan was carefully and thoroughly reviewed by staff.',
      'passive'
    ),
    ['was carefully and thoroughly reviewed']
  );
  assert.deepEqual(
    findings('The constructor was red. The constructor was new.', 'passive'),
    []
  );
});

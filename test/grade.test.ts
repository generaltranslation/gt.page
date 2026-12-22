import assert from 'node:assert/strict';
import test from 'node:test';
import { readability } from '../dist/index.js';

test('familiar readings of ambiguous words remain easy for general readers', () => {
  for (const text of [
    'She tied a bow in her hair.',
    'He put the file on my desk.',
    'They left a mark on the wall.',
    'We watched the ship leave the port.',
    'We parked by the track.',
    'The whole class went out to play.',
    'The team won the game by one point.',
    'My phone is in sleep mode.',
    'Her knee began to bleed.',
    'Can you gauge how he feels?',
    'The key is under the mat.',
    'The leaves fell to the ground.',
    'We had a light lunch at home.',
    'Sam took the lead.',
    'We still have time to change the plan.',
  ]) {
    assert.ok(readability(text).score <= 5, text);
  }
});

test('formatting and case alone cannot make a sentence more technical', () => {
  const source = 'This code has too many lines.';
  const result = readability(source);
  for (const variant of [
    source.toUpperCase(),
    source.toLowerCase(),
    source.replaceAll(' ', '\u00a0'),
    '  “' + source + '”  ',
  ]) {
    assert.equal(readability(variant).score, result.score);
  }
});

test('embedded subjects add a delay before the main verb', () => {
  const nested = 'The map the guide drew showed the path.';
  const direct = 'The guide drew a map of the path.';
  assert.ok(readability(nested).score > readability(direct).score);
});

test('a change of subject resets evidence for specialist words', () => {
  const topic = 'My team played a game of chess.';
  const everyday = 'I put the file on my desk.';
  const combined = readability(topic + ' ' + everyday);
  const low = Math.min(readability(topic).score, readability(everyday).score);
  const high = Math.max(readability(topic).score, readability(everyday).score);
  assert.ok(combined.score >= low && combined.score <= high);
  assert.equal(combined.sentences, 2);
});

test('technical readings have to transfer to other words and settings', () => {
  for (const [plain, specialist] of [
    ['They fixed the link.', 'They adjusted the subnet.'],
    ['Put the chair by the door.', 'Measure the mortise in the door.'],
    ['We tied the rope.', 'We tied the halyard.'],
    ['The card has a picture.', 'The poster needs the crop marks.'],
    ['She drew a thin line.', 'She adjusted the glyph spacing.'],
  ]) {
    assert.ok(
      readability(plain).score < readability(specialist).score,
      specialist
    );
  }
});

test('an intervening clause does not turn two common words into jargon', () => {
  const text = 'I lost my key and the staff helped me look.';
  assert.ok(readability(text).score <= 6);
});

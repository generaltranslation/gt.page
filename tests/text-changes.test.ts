import assert from 'node:assert/strict';
import test from 'node:test';
import { textChanges } from '../src/editor/textChanges.ts';

test('short edits keep the original alignment for ambiguous matches', () => {
  assert.deepEqual(textChanges('ab', 'ba'), [
    { from: 0, to: 1, at: 0, end: 0 },
    { from: 2, to: 2, at: 1, end: 2 },
  ]);
  assert.deepEqual(textChanges('abcabc', 'acbacb'), [
    { from: 1, to: 2, at: 1, end: 1 },
    { from: 3, to: 4, at: 2, end: 2 },
    { from: 5, to: 5, at: 3, end: 4 },
    { from: 6, to: 6, at: 5, end: 6 },
  ]);
});

test('separate edits preserve a long run of repeated characters', () => {
  const middle = 'a'.repeat(20_000);
  assert.deepEqual(textChanges('X' + middle + 'Y', 'Z' + middle + '!'), [
    { from: 0, to: 1, at: 0, end: 1 },
    { from: 20_001, to: 20_002, at: 20_001, end: 20_002 },
  ]);
  assert.deepEqual(textChanges(middle, 'X' + middle + 'Y'), [
    { from: 0, to: 0, at: 0, end: 1 },
    { from: 20_000, to: 20_000, at: 20_001, end: 20_002 },
  ]);
});

test('Unicode replacements and deletions use UTF-16 positions in both texts', () => {
  const left = '🙃'.repeat(1000);
  const right = 'e\u0301'.repeat(500);
  const before = '🌿X' + left + '🌲' + right + 'Y.';
  const after = '🌿🍁Z' + left + right + '🌱.';
  assert.deepEqual(textChanges(before, after), [
    { from: 2, to: 3, at: 2, end: 5 },
    { from: 2003, to: 2005, at: 2005, end: 2005 },
    { from: 3005, to: 3006, at: 3005, end: 3007 },
  ]);
});

test('large dense replacements and pastes keep common edges intact', () => {
  const before = '🐇' + 'x'.repeat(100_000) + '🦉';
  const after = '🐇' + '🐦'.repeat(100_000) + '🦉';
  assert.deepEqual(textChanges(before, after), [
    { from: 2, to: 100_002, at: 2, end: 200_002 },
  ]);
  assert.deepEqual(textChanges('🐇🦉', after), [
    { from: 2, to: 2, at: 2, end: 200_002 },
  ]);
});

function checkEdits(before: string, after: string) {
  let oldPos = 0;
  let newPos = 0;
  let rebuilt = '';
  let distance = 0;
  for (const { from, to, at, end } of textChanges(before, after)) {
    assert.ok(oldPos <= from && from <= to && to <= before.length);
    assert.ok(newPos <= at && at <= end && end <= after.length);
    assert.ok(from < to || at < end);
    const kept = before.slice(oldPos, from);
    const removed = before.slice(from, to);
    const inserted = after.slice(at, end);
    assert.equal(kept, after.slice(newPos, at));
    // With the Unicode flag only unmatched surrogate halves satisfy this.
    for (const piece of [kept, removed, inserted])
      assert.doesNotMatch(piece, /[\uD800-\uDFFF]/u);
    rebuilt += kept + inserted;
    distance += Array.from(removed).length + Array.from(inserted).length;
    oldPos = to;
    newPos = end;
  }
  assert.equal(rebuilt + before.slice(oldPos), after);
  return distance;
}

test('seeded mixed edits reconstruct each target without splitting surrogate pairs', () => {
  let seed = 0x423168;
  const random = (bound: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * bound);
  };
  const alphabet = Array.from('abaaa 🐦🌲\n字e\u0301');
  const sample = (size: number) =>
    Array.from({ length: size }, () => alphabet[random(alphabet.length)]!);
  for (let i = 0; i < 160; i++) {
    const source = sample(i % 2 ? 600 + random(1400) : random(300));
    const target = source.slice();
    const edits = random(15);
    let cost = 0;
    for (let j = 0; j < edits; j++) {
      const inserted = sample(random(5));
      const deleted = target.splice(
        random(target.length + 1),
        random(5),
        ...inserted
      );
      cost += deleted.length + inserted.length;
    }
    const before = source.join('');
    const after = target.join('');
    assert.ok(checkEdits(before, after) <= cost);
    assert.ok(checkEdits(after, before) <= cost);
    if (i % 5 === 0) checkEdits(before, sample(random(1200)).join(''));
  }
});

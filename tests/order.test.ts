import assert from 'node:assert/strict';
import test from 'node:test';
import { moveDocument, restoreOrder } from '../src/library/order.ts';

const a = { id: 'a', title: 'Untitled' };
const b = { id: 'b', title: 'Untitled' };
const c = { id: 'c', title: 'Notes' };

test('move by ID to the final index without changing the originals', () => {
  const docs = [a, b, c];
  const moved = moveDocument(docs, a.id, 2);
  assert.deepEqual(moved, [b, c, a]);
  assert.equal(moved[2], a);
  assert.deepEqual(moveDocument(moved, a.id, 0), [a, b, c]);
  assert.deepEqual(moveDocument(docs, a.id, 1), [b, a, c]);
  assert.deepEqual(docs, [a, b, c]);
});

test('invalid and unchanged moves preserve the list reference', () => {
  const docs = [a, b, c];
  for (const index of [-1, 1, 1.5, 3, NaN]) {
    assert.equal(moveDocument(docs, b.id, index), docs);
  }
  assert.equal(moveDocument(docs, 'deleted', 0), docs);
});

test('restore manual order after edits, additions and deletions', () => {
  const edited = { ...b, title: 'Updated' };
  const added = { id: 'd', title: 'New' };
  const docs = [edited, added, a, c];
  assert.deepEqual(restoreOrder(docs, ['c', 'deleted', 'b']), [
    added,
    a,
    c,
    edited,
  ]);
  assert.deepEqual(docs, [edited, added, a, c]);
});

test('invalid or repeated saved IDs never remove or duplicate documents', () => {
  const docs = [a, b, c];
  for (const invalid of [null, 'b', {}, [], [false, 0, null]]) {
    assert.deepEqual(restoreOrder(docs, invalid), docs);
  }
  assert.deepEqual(restoreOrder(docs, ['b', 0, 'a', null, 'b', 'c']), [
    b,
    a,
    c,
  ]);
});

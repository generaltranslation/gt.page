import assert from 'node:assert/strict';
import test from 'node:test';
import { dragScroll } from '../src/editor/drag.ts';
import { listPosition } from '../src/workspace/listDrag.ts';

const viewport = { top: 20, bottom: 420, left: 0, right: 220 };
const tree = { top: 80, bottom: 320, left: 12, right: 208 };

test('dragging outside the tree or its visible viewport has no drop target', () => {
  for (const [x, y] of [
    [40, 79],
    [40, 320],
    [40, 400],
    [11, 120],
    [208, 120],
  ] as const)
    assert.equal(dragScroll({ x, y }, tree, viewport), undefined);

  const tall = { ...tree, top: -50, bottom: 600 };
  assert.equal(dragScroll({ x: 40, y: 19 }, tall, viewport), undefined);
  assert.equal(dragScroll({ x: 40, y: 420 }, tall, viewport), undefined);
  assert.equal(dragScroll({ x: 40, y: 100 }, tree, viewport), 0);
});

test('edge scrolling stops at the ends of the tree, even with other content below it', () => {
  const edge = (y: number, top: number, bottom: number) =>
    dragScroll({ x: 50, y }, { ...tree, top, bottom }, viewport);
  assert.equal(edge(25, -60, 600), -7);
  assert.equal(edge(25, 18, 600), -2);
  assert.equal(edge(25, 20, 600), 0);
  assert.equal(edge(410, -60, 600), 7);
  assert.equal(edge(410, -60, 423), 3);
  assert.equal(edge(410, -60, 420), 0);
});

test('sorting keeps the grabbed row inside its list and respects the grab point', () => {
  assert.deepEqual(listPosition(3, 96, 3, 24), { top: 0, index: 0 });
  assert.deepEqual(listPosition(60, 96, 3, 24), { top: 36, index: 1 });
  assert.deepEqual(listPosition(110, 96, 3, 0), { top: 64, index: 2 });
  assert.deepEqual(listPosition(28, 32, 1, 4), { top: 0, index: 0 });
});

test('another list accepts drops before, between and after files', () => {
  const gap = (y: number) => listPosition(y, 64, 2).index;
  assert.deepEqual([0, 15, 16, 47, 48, 64].map(gap), [0, 0, 1, 1, 2, 2]);
  assert.equal(listPosition(7, 32, 1).index, 0);
  assert.equal(listPosition(20, 32, 1).index, 1);
  assert.equal(listPosition(0, 0, 0).index, 0);
});

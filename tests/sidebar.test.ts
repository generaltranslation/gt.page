import assert from 'node:assert/strict';
import test from 'node:test';
import { panelWidth, resizedWidth, widthRange } from '../src/editor/sidebar.ts';

test('Writing follows the outer window until a width is saved', () => {
  for (const [viewport, expected] of [
    [1024, 260],
    [1280, 260],
    [1440, 288],
    [1600, 320],
    [1920, 320],
  ] as const) {
    assert.equal(panelWidth('writing', viewport, null), expected);
    assert.equal(panelWidth('writing', viewport, 352), 352);
  }
  assert.equal(panelWidth('library', 1440, null), 252);
  assert.equal(panelWidth('studio', 1440, null), 418);
});

test('dragging moves the divider in the same direction on either side', () => {
  assert.equal(resizedWidth('library', 264, 40, 1440), 304);
  assert.equal(resizedWidth('studio', 380, -32, 1440), 348);
  assert.equal(resizedWidth('writing', 288, 40, 1440), 248);
  assert.equal(resizedWidth('writing', 288, -40, 1440), 328);
  assert.equal(resizedWidth('writing', 288, 800, 1440), 240);
  assert.equal(resizedWidth('library', 240, 800, 1440), 420);
});

test('ignore invalid preferences and limit widths without discarding a desktop preference', () => {
  for (const value of [null, -2, '350', {}, NaN, Infinity])
    assert.equal(panelWidth('writing', 1440, value), 288);
  for (const side of ['writing', 'library'] as const) {
    const saved = 400;
    assert.ok(panelWidth(side, 320, saved) <= 320 * 0.92);
    assert.equal(panelWidth(side, 1440, saved), saved);
    assert.equal(panelWidth(side, 1440, 1e9), widthRange(side, 1440).max);
  }
});

test('even the widest Customize layout leaves room for the full Writing panel', () => {
  for (const viewport of [781, 900, 1024, 1280, 1440, 1920]) {
    const remaining = viewport - widthRange('studio', viewport).max;
    assert.ok(remaining * 0.92 >= widthRange('writing', viewport).max);
  }
});

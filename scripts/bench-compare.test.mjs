import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, limit, ratioOf } from './bench-compare.mjs';

const pairs = (ratio) => [
  { base: 10, head: 10 * ratio },
  { base: 20, head: 20 * ratio },
  { base: 30, head: 30 * ratio },
];

function runs(...ratios) {
  return () => pairs(ratios.shift());
}

test('paired ratios ignore one slow run', () => {
  assert.equal(
    ratioOf([
      { base: 10, head: 10 },
      { base: 10, head: 90 },
      { base: 50, head: 50 },
    ]),
    1
  );
});

test('fail only when a large slowdown repeats', () => {
  assert.equal(
    compare('grade', runs(limit + 0.5, limit + 0.5)).status,
    'regression'
  );
  assert.equal(compare('grade', runs(limit + 0.5, 1)).status, 'ok');
  assert.equal(compare('grade', runs(limit - 0.05)).status, 'ok');
  assert.equal(compare('grade', runs(0.5)).status, 'ok');
});

test('a scenario the baseline cannot run is not a regression', () => {
  assert.equal(compare('grade', () => undefined).status, 'new');
});

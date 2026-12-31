import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTyping, comparisonSummary, failedChecks } from './compare.mjs';

function trial(ms) {
  return {
    coldStart: 500,
    initialGrade: 110,
    regrade: 90,
    reopen: 400,
    typing: Array(36).fill(ms),
    keyToInput: Array(36).fill(2),
    inputToFrame: Array(36).fill(ms - 3),
    frameToTask: Array(36).fill(1),
  };
}

function compare(pairs) {
  const queue = {
    base: pairs.map(([base]) => trial(base)),
    head: pairs.map(([, head]) => trial(head)),
  };
  return compareTyping((side) => queue[side].shift(), 3);
}

test('shared delays stay visible while only the desktop typing gate changes', async () => {
  const comparison = await compare([
    [190, 180],
    [120, 125],
    [25, 100],
  ]);
  const { head } = comparison.rounds[0];
  assert.equal(comparison.rounds.length, 1);
  assert.equal(comparison.regressed, false);
  assert.deepEqual(head.stages, {
    keyToInput: 2,
    inputToFrame: 177,
    frameToTask: 1,
  });
  const typing = head.results.find((row) => row.metric === 'typing');
  assert.equal(typing.samples, 108);
  assert.deepEqual(failedChecks(head.results), [typing]);
  const startup = { metric: 'coldStart', exceeded: true };
  assert.deepEqual(failedChecks([...head.results, startup], comparison), [
    startup,
  ]);
  assert.match(comparisonSummary(comparison, 'Mac'), /over 50/);
});

test('a slowdown must clear both thresholds and recur in fresh pairs', async () => {
  const first = [
    [20, 35],
    [100, 130],
    [50, 50],
  ];
  const second = [
    [20, 30],
    [100, 125],
    [100, 120],
    [20, 34],
    [20, 38],
  ];
  const result = await compare([...first, ...second]);
  assert.deepEqual(
    result.rounds.map((r) => r.pairs.length),
    [3, 5]
  );
  assert.equal(result.regressed, false);
  assert.deepEqual(failedChecks(result.rounds[0].head.results, result), []);
});

test('alternates order across rounds and blocks repeated slowdowns even within budget', async () => {
  const order = [];
  const result = await compareTyping((side) => {
    order.push(side);
    return trial(side === 'base' ? 20 : 35);
  }, 3);
  assert.deepEqual(
    order,
    Array(4).fill(['base', 'head', 'head', 'base']).flat()
  );
  assert.equal(result.regressed, true);
  const checks = failedChecks(result.rounds[0].head.results, result);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].metric, 'typing');
  assert.equal(checks[0].exceeded, false);
  assert.match(comparisonSummary(result, 'Mac'), /regression confirmed/);
});

test('rejects insufficient runs, incomplete diagnostics and broken probes', async () => {
  await assert.rejects(
    compareTyping(() => trial(30), 2),
    /three pairs/
  );
  await assert.rejects(
    compareTyping(() => ({ ...trial(20), frameToTask: [] }), 3),
    /frameToTask/
  );
  await assert.rejects(
    compareTyping(() => trial(NaN), 3),
    /invalid timing/
  );
  await assert.rejects(
    compareTyping(() => {
      throw new Error('missing worker');
    }, 3),
    /missing worker/
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { summarize } from './metrics.mjs';

const trial = {
  coldStart: 450,
  typing: Array.from({ length: 19 }, (_, i) => 19 - i),
  initialGrade: 180,
  regrade: 150,
  reopen: 420,
};

test('startup counts processes and typing counts individual keystrokes', () => {
  const rows = summarize([trial, { ...trial, coldStart: 550, typing: [130] }]);
  const startup = rows.find((row) => row.metric === 'coldStart');
  const typing = rows.find((row) => row.metric === 'typing');
  assert.equal(startup.samples, 2);
  assert.equal(startup.median, 500);
  assert.equal(typing.samples, 20);
  assert.equal(typing.median, 10.5);
  assert.equal(typing.p95, 19);
  assert.ok(rows.every((row) => !row.exceeded));
});

test('budgets catch slow typing tails and sustained delays', () => {
  const rows = summarize([
    { ...trial, typing: [...trial.typing, 100, 100], regrade: 1200 },
  ]);
  assert.deepEqual(
    rows.filter((row) => row.exceeded).map((row) => row.metric),
    ['typing', 'regrade']
  );
});

test('a failed probe cannot produce a passing report', () => {
  assert.throws(() => summarize([]), /coldStart/);
  assert.throws(
    () => summarize([{ ...trial, initialGrade: NaN }]),
    /initialGrade/
  );
  assert.throws(() => summarize([trial, { ...trial, typing: [] }]), /typing/);
});

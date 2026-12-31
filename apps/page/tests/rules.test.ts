import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changeRules,
  loadRules,
  parseRule,
  ruleLimits,
  writeRule,
  type Rule,
} from '../src/remix/rules.ts';

const rule: Rule = {
  id: 'no-however',
  name: 'However',
  description: 'Consider a simpler transition.',
  color: '#aB12cd',
  source:
    'function* detect(text: string) {\n  yield { start: 0, end: 7 };\n}\n',
};

test('the local record keeps source exactly and discards preview and tool data', () => {
  const payload = { ...rule, sample: 'However, ...', previewId: '123' };
  const parsed = parseRule(payload);
  payload.source = 'changed';
  assert.deepEqual(parsed, rule);
  assert.deepEqual(parseRule(parsed), parsed);
});

test('validate rule IDs, labels, code and color on both read and write', async () => {
  for (const invalid of [null, [], 'bad', 1, {}])
    assert.throws(() => parseRule(invalid));
  for (const id of ['0', '', '-', 'No', 'no match', 'a.b', 'a'.repeat(49)])
    assert.throws(() => parseRule({ ...rule, id }));
  for (const color of ['pink', '#fff', '#ffaa0011', '#ffffff; display:none'])
    assert.throws(() => parseRule({ ...rule, color }));
  for (const key of ['name', 'description', 'source'] as const) {
    const limit = ruleLimits[key];
    const value = 'x'.repeat(limit);
    assert.equal(parseRule({ ...rule, [key]: value })[key], value);
    for (const invalid of [123, null, '', ' \t', value + 'x'])
      assert.throws(() => parseRule({ ...rule, [key]: invalid }));
  }
  await assert.rejects(writeRule(null, { ...rule, source: '' }), /rule code/);
});

test('update and delete require the exact original rule, even across tabs', () => {
  const before = changeRules([], null, rule);
  const after = { ...rule, name: 'New name' };
  assert.deepEqual(changeRules(before, rule, after), [after]);
  assert.deepEqual(changeRules(before, rule, null), []);
  assert.deepEqual(before, [rule]);
  assert.throws(() => changeRules(before, null, rule));
  assert.throws(() => changeRules([], rule, after));
  assert.throws(() => changeRules(before, rule, { ...after, id: 'other' }));
  assert.throws(() => changeRules(before, null, null));
  for (const patch of [
    { name: 'Changed' },
    { source: rule.source + ' ' },
    { color: '#000000' },
    { description: 'Changed' },
  ]) {
    const stale = { ...rule, ...patch };
    for (const next of [after, null])
      assert.throws(() => changeRules(before, stale, next), /another tab/);
  }
});

test('at capacity rules can still be updated or deleted', () => {
  const saved = Array.from({ length: ruleLimits.count }, (_, i) => ({
    ...rule,
    id: 'rule-' + i,
  }));
  const first = saved[0];
  assert.ok(first);
  assert.throws(() => changeRules(saved, null, rule), /up to 20/);
  assert.equal(changeRules(saved, first, first).length, saved.length);
  const smaller = changeRules(saved, first, null);
  assert.equal(smaller.length, saved.length - 1);
  const created = changeRules(smaller, null, rule);
  const ids = created.map(({ id }) => id);
  assert.deepEqual(ids, [...ids].sort());
});

test('an unavailable IndexedDB reports failure without persisting elsewhere', async () => {
  await assert.rejects(loadRules(), /local storage/);
  await assert.rejects(writeRule(null, rule), /local storage/);
});

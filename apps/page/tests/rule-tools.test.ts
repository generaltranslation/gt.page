import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createRuleTools,
  ruleInfo,
  runChecks,
  type RuleState,
} from '../src/remix/ruleTools.ts';
import { ruleStorageErrors, ruleErrors } from '../src/remix/errors.ts';
import { changeRules, type Rule } from '../src/remix/rules.ts';
import { project } from '../src/grading/document.ts';
import { mapFindings } from '../src/grading/projection.ts';
import { schema } from '../src/editor/schema.ts';

const rule: Rule = {
  id: 'adverb',
  name: 'Avoid really',
  description: 'Choose a specific adjective.',
  color: '#cc7441',
  source:
    'function* detect(text:string) { for(const m of text.matchAll(/really/g)) yield { start:m.index!, end:m.index!+6 } }',
};

function setup(rules: Rule[] = []) {
  const state: RuleState = {
    rules,
    disabled: [],
    paused: false,
    show(draft) {
      state.preview = draft;
    },
    commit(next, removed) {
      state.rules = next;
      state.preview = undefined;
      state.disabled = state.disabled.filter((id) => id !== removed);
    },
  };
  const call = createRuleTools(
    () => state,
    async (source, text) => {
      if (source === 'broken') throw Error('Failed');
      return Array.from(text.matchAll(/really/g), (m) => ({
        start: m.index,
        end: m.index + 6,
      }));
    },
    async (previous, next) => changeRules(state.rules!, previous, next)
  );
  return { state, call };
}

test('a rule is only persisted after approval of the latest working preview', async () => {
  const { state, call } = setup();
  const sample = 'It is really warm.';
  assert.deepEqual(await call('test_rule', { source: rule.source, sample }), {
    matches: [{ start: 6, end: 12 }],
  });
  assert.equal(state.preview, undefined);
  assert.deepEqual(
    await call('create_rule', { ...rule, sample, color: 'red' }),
    {
      error: ruleStorageErrors.color,
    }
  );
  const first = await call('create_rule', { ...rule, sample });
  assert.ok('previewId' in first);
  assert.deepEqual(state.rules, []);
  assert.deepEqual(await call('read_rule', { id: rule.id }), {
    saved: null,
    draft: rule,
  });
  assert.deepEqual(
    await call('update_rule', { id: rule.id, source: 'broken', sample }),
    { error: ruleErrors.failed }
  );
  assert.ok(
    'error' in (await call('create_rule', { ...rule, id: 'another', sample }))
  );
  const name = 'Filler words';
  const second = await call('update_rule', { id: rule.id, name, sample });
  assert.ok('previewId' in second);
  assert.notEqual(second.previewId, first.previewId);
  assert.ok(
    'error' in (await call('save_rule', { previewId: first.previewId }))
  );
  assert.deepEqual(state.rules, []);
  assert.deepEqual(await call('save_rule', { previewId: second.previewId }), {
    saved: rule.id,
  });
  assert.deepEqual(state.rules, [{ ...rule, name }]);
  assert.deepEqual(await call('list_rules', {}), {
    rules: [
      {
        id: rule.id,
        name,
        description: rule.description,
        color: rule.color,
        enabled: true,
      },
    ],
    preview: null,
  });
  assert.ok(
    'error' in (await call('save_rule', { previewId: second.previewId }))
  );
  assert.ok('error' in (await call('create_rule', { ...rule, sample })));
});

test('discarding an edit leaves a saved rule intact and deletion clears its preference', async () => {
  const { state, call } = setup([rule]);
  assert.equal(ruleInfo(rule).id, 'custom.adverb');
  state.disabled = ['custom.adverb', 'english.adverb'];
  assert.partialDeepStrictEqual(await call('list_rules', {}), {
    rules: [{ id: 'adverb', enabled: false }],
  });
  const id = rule.id;
  const sample = 'This is really hot.';
  await call('update_rule', { id, sample, color: '#000000' });
  const draft = await call('preview_rule', { id, sample: 'Interesting.' });
  assert.ok('matches' in draft);
  assert.deepEqual(draft.matches, []);
  assert.equal(state.preview?.rule.color, '#000000');
  assert.ok('error' in (await call('delete_rule', { id })));
  assert.deepEqual(await call('discard_rule_preview', {}), { discarded: true });
  assert.deepEqual(await call('read_rule', { id }), {
    saved: rule,
    draft: null,
  });
  assert.deepEqual(await call('delete_rule', { id }), { deleted: id });
  assert.deepEqual(state.disabled, ['english.adverb']);
  assert.deepEqual(await call('list_rules', {}), { rules: [], preview: null });
});

test('rejected storage, paused previews and canceled tests cannot silently commit', async () => {
  const { state, call } = setup();
  const input = { ...rule, sample: 'really' };
  const abort = new AbortController();
  const pending = call('create_rule', input, abort.signal);
  const concurrent = call('create_rule', input);
  abort.abort();
  assert.ok('error' in (await concurrent));
  assert.ok('error' in (await pending));
  assert.equal(state.preview, undefined);
  state.paused = true;
  assert.ok('error' in (await call('create_rule', input)));
  state.paused = false;
  const ready = await call('create_rule', input);
  assert.ok('previewId' in ready);
  const fail = createRuleTools(
    () => state,
    undefined,
    async () => {
      throw Error('private browser details');
    }
  );
  assert.deepEqual(await fail('save_rule', { previewId: ready.previewId }), {
    error: ruleStorageErrors.access,
  });
  assert.deepEqual(await call('read_rule', { id: rule.id }), {
    saved: null,
    draft: rule,
  });
  assert.deepEqual(state.rules, []);
});

test('checks skip disabled rules, isolate failures and map sorted UTF-16 results to the correct blocks', async () => {
  const { state } = setup([
    rule,
    { ...rule, id: 'bad', source: 'bad' },
    { ...rule, id: 'off', source: 'off' },
  ]);
  state.disabled = ['english.adverb', 'custom.off'];
  const doc = schema.node('doc', null, [
    schema.node('title', null, schema.text('😀 really')),
    schema.node('paragraph', null, [
      schema.text('re'),
      schema.text('ally', [schema.mark('strong')]),
    ]),
  ]);
  const snapshot = project(doc);
  const sources: string[] = [];
  const run = runChecks(
    () => state,
    async (source, text) => {
      sources.push(source);
      if (source === 'bad') throw Error(text);
      return [
        { start: 10, end: 16 },
        { start: 3, end: 9 },
      ];
    }
  );
  const result = await run(snapshot.text);
  assert.deepEqual(sources, [rule.source, 'bad']);
  assert.deepEqual(result.ruleErrors, ['custom.bad']);
  assert.deepEqual(
    result.issues.map((i) => i.type),
    ['custom.adverb', 'custom.adverb']
  );
  const findings = mapFindings(snapshot, result.issues);
  assert.deepEqual(
    findings.map((f) => doc.textBetween(f.from, f.to)),
    ['really', 'really']
  );
  assert.ok(!('source' in ruleInfo(rule)));
});

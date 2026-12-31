import assert from 'node:assert/strict';
import test from 'node:test';
import { gradePangram } from '../src/library/pangramCheck.ts';
import {
  pangramAccount,
  pangramProblems,
  pangramScanner,
  scanPangram,
} from '../src/library/pangram.ts';
import { UserError } from '../src/editor/locale.ts';

const signal = new AbortController().signal;

test('switching documents runs one scan at a time and drops cancelled work', async () => {
  const calls: string[] = [];
  const scanner = pangramScanner(async (text) => {
    calls.push(text);
    if (text === 'First') {
      await Promise.resolve();
      throw new UserError(pangramProblems.credits);
    }
    return [];
  });
  const controller = new AbortController();
  const pending = scanner('First', signal, true);
  const stale = scanner('Second', controller.signal, true);
  const latest = scanner('Latest', signal, false);
  await Promise.resolve();
  assert.deepEqual(calls, ['First']);
  controller.abort();
  await assert.rejects(pending, { message: pangramProblems.credits });
  await assert.rejects(stale, { name: 'AbortError' });
  assert.deepEqual(await latest, []);
  assert.deepEqual(calls, ['First', 'Latest']);
});

test('one document-scoped gt-grader plugin call masks inline code and returns exact UTF-16 findings', async () => {
  const text = 'A 🍏. const hidden = 1;\nA passage from a model.';
  const start = text.indexOf('const');
  const end = text.indexOf('\n');
  const issue = text.indexOf('A passage');
  let calls = 0;
  const matches = await gradePangram(
    { text, runs: [{ start: 0, pos: 1 }], opaque: [{ start, end }] },
    signal,
    async (prose, active) => {
      calls++;
      assert.equal(active.aborted, false);
      assert.equal(
        prose,
        text.slice(0, start) + ' '.repeat(end - start) + text.slice(end)
      );
      await Promise.resolve();
      return [{ start: issue, end: text.length }];
    }
  );
  assert.equal(calls, 1);
  assert.deepEqual(matches, [
    { type: 'pangram.likelyAI', start: issue, end: text.length },
  ]);
});

test('the grader keeps each confidence level with the right passage', async () => {
  const issues = await gradePangram(
    {
      text: 'One. Two. Three. Four. Five.',
      runs: [{ start: 0, pos: 1 }],
      opaque: [],
    },
    signal,
    async () => [
      { start: 5, end: 9, confidence: 'Medium' },
      { start: 0, end: 4, confidence: 0.954 },
      { start: 10, end: 16, confidence: 0.99999 },
      { start: 17, end: 22, confidence: 'Low' },
      { start: 23, end: 28, confidence: 'High' },
    ]
  );
  assert.deepEqual(
    issues.map(({ start, advice }) => [start, advice]),
    [
      [0, 'Pangram flagged this passage with 95.4% confidence.'],
      [5, 'Pangram flagged this passage with medium confidence.'],
      [10, 'Pangram flagged this passage with >99.9% confidence.'],
      [17, 'Pangram flagged this passage with low confidence.'],
      [23, 'Pangram flagged this passage with high confidence.'],
    ]
  );
});

test('Pangram rounds down to tenths and shows >99.9% starting at 99.95%', async () => {
  const text = 'A flagged passage.';
  const snapshot = { text, runs: [{ start: 0, pos: 1 }], opaque: [] };
  for (const [confidence, expected] of [
    [0.0009, '0%'],
    [0.4569, '45.6%'],
    [0.9989519537592634, '99.8%'],
    [0.999499, '99.9%'],
    [0.9995, '>99.9%'],
    [1, '>99.9%'],
  ] as const) {
    const [issue] = await gradePangram(snapshot, signal, async () => [
      { start: 0, end: text.length, confidence },
    ]);
    assert.equal(
      issue?.advice,
      `Pangram flagged this passage with ${expected} confidence.`
    );
  }
});

test('canceled, empty, oversized and failed scans never turn into clean reports', async () => {
  const snapshot = {
    text: 'An original sentence.',
    runs: [{ start: 0, pos: 1 }],
    opaque: [],
  };
  const skip = async () => assert.fail('Unexpected scan');
  await assert.rejects(
    gradePangram(
      { ...snapshot, opaque: [{ start: 0, end: snapshot.text.length }] },
      signal,
      skip
    ),
    /Write some text/
  );
  await assert.rejects(
    gradePangram({ ...snapshot, text: 'a'.repeat(200_001) }, signal, skip),
    /200,000/
  );
  await assert.rejects(gradePangram(snapshot, AbortSignal.abort(), skip), {
    name: 'AbortError',
  });
  const controller = new AbortController();
  await assert.rejects(
    gradePangram(snapshot, controller.signal, async (_text, active) => {
      controller.abort();
      assert.ok(active.aborted);
      return [{ start: 0, end: 2 }];
    }),
    { name: 'AbortError' }
  );
  await assert.rejects(
    gradePangram(snapshot, signal, async () => {
      throw new UserError(pangramProblems.credits);
    }),
    { message: pangramProblems.credits }
  );
});

test('the web editor cannot sign in or submit text to Pangram', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', async () =>
    assert.fail('Unexpected request')
  );
  await assert.rejects(pangramAccount('login'), {
    message: pangramProblems.access,
  });
  await assert.rejects(scanPangram('Private', signal), {
    message: pangramProblems.access,
  });
  assert.equal(network.mock.callCount(), 0);
});

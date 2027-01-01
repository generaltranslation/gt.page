import assert from 'node:assert/strict';
import test from 'node:test';
import { findings } from './findings.ts';

test('still is not an adverb issue but can sit inside a passive', () => {
  const text =
    'We still have time. It still works quickly. The file is still being reviewed.';
  assert.deepEqual(findings(text, 'english.adverb'), ['quickly']);
  assert.deepEqual(findings(text, 'english.passive'), [
    'is still being reviewed',
  ]);
});

test('get started is passive only when an agent is named', () => {
  for (const text of [
    'Get started',
    'To get started, run the command.',
    'How to get started',
    'Ready to get started?',
    "Let's get started.",
    'Teams can get started in minutes.',
    'Here is how developers get started.',
    'The project got started in 2020.',
    'To get started by installing the package, open a terminal.',
  ])
    assert.deepEqual(findings(text, 'english.passive'), [], text);
  assert.deepEqual(
    findings(
      'Engines get started by a timer. The engine was started. Jobs get queued.',
      'english.passive'
    ),
    ['get started', 'was started', 'get queued']
  );
});

test('fail to is indirect only when negated', () => {
  assert.deepEqual(
    findings(
      'The build fails to compile. The request failed to load. ' +
        'Retry jobs that fail to start. The server is failing to respond.',
      'english.negativeOrIndirect'
    ),
    []
  );
  assert.deepEqual(
    findings(
      'It never fails to impress. Do not fail to reply. Don’t fail to reply. ' +
        'You must not fail to sign.',
      'english.negativeOrIndirect'
    ),
    ['never fails to', 'Do not fail to', 'Don’t fail to', 'not fail to']
  );
});

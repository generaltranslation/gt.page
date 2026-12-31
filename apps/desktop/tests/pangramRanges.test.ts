import assert from 'node:assert/strict';
import test from 'node:test';
import { pangramRanges } from '../src/pangramRanges.ts';

function window(
  start_index: number,
  end_index: number,
  text: string,
  label = 'AI-Generated'
) {
  return { label, start_index, end_index, text };
}

test('only AI-generated windows become findings, merging overlaps in document order', () => {
  const text = 'I wrote this. Edited. Machine words here. End.';
  const windows = [
    window(30, 41, 'words here.'),
    window(0, 14, 'I wrote this. ', 'Human Written'),
    window(14, 22, 'Edited. ', 'AI-Assisted'),
    window(22, 36, 'Machine words '),
    window(42, 46, 'End.'),
  ];
  assert.deepEqual(
    pangramRanges(text, {
      stage: 'STAGE_SUCCESS',
      text,
      windows,
      num_ai_segments: 3,
    }),
    [
      { start: 22, end: 41 },
      { start: 42, end: 46 },
    ]
  );
  assert.deepEqual(
    pangramRanges('Edited.', {
      windows: [
        {
          ...window(0, 7, 'Edited.', 'AI-Assisted'),
          ai_assistance_score: 0.98,
        },
      ],
    }),
    []
  );
});

test('each flagged passage keeps only its validated classification confidence', () => {
  const text = 'One. Two. Three. Four.';
  const windows = [
    {
      ...window(0, 4, 'One.'),
      confidence: 'High',
      calibrated_confidence: 0.964,
    },
    { ...window(5, 9, 'Two.'), confidence: 'Medium', calibrated_confidence: 4 },
    { ...window(10, 16, 'Three.'), calibrated_confidence: 0 },
    {
      ...window(17, 22, 'Four.'),
      confidence: 'unexpected',
      calibrated_confidence: -0.1,
      ai_assistance_score: 0.99,
      class_probabilities: [0.01, 0, 0.99],
    },
  ];
  assert.deepEqual(pangramRanges(text, { windows, fraction_ai: 1 }), [
    { start: 0, end: 4, confidence: 0.964 },
    { start: 5, end: 9, confidence: 'Medium' },
    { start: 10, end: 16, confidence: 0 },
    { start: 17, end: 22 },
  ]);
});

test('normalized spacing and Unicode map back to the original UTF-16 passage', () => {
  const passage = 'cafe\u0301\t today.';
  const text = '  Hi 🦊.\r\n  ' + passage + '  ';
  const windows = [window(6, 17, 'café today.')];
  const ranges = pangramRanges(text, { text: 'Hi 🦊. café today.', windows });
  assert.deepEqual(
    ranges.map(({ start, end }) => text.slice(start, end)),
    [passage]
  );
  assert.deepEqual(
    pangramRanges('🦊 fox 🦊 fox', {
      segments: [window(8, 11, 'fox')],
    }),
    [{ start: 10, end: 13 }]
  );
  assert.deepEqual(
    pangramRanges('🦊 fox 🦊 fox', {
      segments: [window(10, 13, 'fox')],
    }),
    [{ start: 10, end: 13 }]
  );
});

test('quoted segments must have an unambiguous location', () => {
  const segment = { label: 'AI-Generated', text: 'one word' };
  assert.deepEqual(pangramRanges('My one\n  word.', { segments: [segment] }), [
    { start: 3, end: 13 },
  ]);
  for (const text of ['one word and one word', 'different'])
    assert.throws(() => pangramRanges(text, { segments: [segment] }));
  assert.throws(() =>
    pangramRanges('🦊aaaa', { windows: [window(2, 4, 'aa')] })
  );
});

test('stale, failed, partial and malformed results cannot look like clean scans', () => {
  const good = window(0, 7, 'Private', 'Human Written');
  const windows = [good];
  for (const result of [
    null,
    {},
    { windows: [] },
    { windows: [null] },
    { windows, text: 'another' },
    { windows, truncated: true },
    { windows, num_ai_segments: 1 },
    { windows, num_human_segments: 2 },
    { windows, num_ai_assisted_segments: 1 },
    { windows, stage: 'STAGE_FAILED' },
    { windows: [{ ...good, label: 'Unknown' }] },
    { windows: [{ ...good, text: 'Else' }] },
    { windows: [{ ...good, end_index: 15 }] },
    { windows: [{ ...good, start_index: -1 }] },
    { windows: [{ ...good, start_index: null, end_index: null }] },
    { windows: [{ ...good, end_index: 1.5 }] },
  ])
    assert.throws(() => pangramRanges('Private', result), {
      message: 'Invalid Pangram result',
    });
  assert.throws(() =>
    pangramRanges('e\u0301', { windows: [window(0, 1, 'e')] })
  );
});

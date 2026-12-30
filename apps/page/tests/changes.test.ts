import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChanges,
  editorContext,
  maxChangeBytes,
} from '../src/remix/changes.ts';

const sources = {
  'Page.tsx': 'export default () => <p>One</p>',
  'page.css': 'a b a',
};

test('exports the current editable files and return format without document or build data', () => {
  const context = editorContext({
    ...sources,
    'grading/analyze.ts': 'export const score = 3',
    'draft.json': 'private draft',
    'vendor.js': 'compiled bundle',
  });
  assert.ok(context.includes(sources['Page.tsx']));
  assert.ok(
    context.includes('--- grading/analyze.ts ---\nexport const score = 3')
  );
  assert.match(context, /changes\.json/);
  assert.doesNotMatch(context, /private draft|compiled bundle/);
});

test('rejects empty and oversized change sets', () => {
  for (const edits of [
    [],
    Array(65).fill({}),
    [{ file: 'new.ts', before: '', after: 'x'.repeat(maxChangeBytes) }],
  ])
    assert.throws(() => applyChanges(JSON.stringify({ edits }), sources));
});

test('applies literal replacements in order and creates a new module', () => {
  const original = { ...sources };
  const edits = [
    { file: 'Page.tsx', before: 'One', after: '$&' },
    { file: 'Page.tsx', before: '$&', after: 'Two' },
    { file: 'ui/Control.tsx', before: '', after: 'export const a = 1' },
  ];
  const text = JSON.stringify({ edits });
  for (const input of [text, '```json\n' + text + '\n```']) {
    assert.deepEqual(applyChanges(input, sources), {
      'Page.tsx': 'export default () => <p>Two</p>',
      'page.css': 'a b a',
      'ui/Control.tsx': 'export const a = 1',
    });
  }
  assert.deepEqual(sources, original);
});

test('rejects unsafe paths, ambiguous or stale edits, and overwrites without partial changes', () => {
  const original = { ...sources };
  const first = { file: 'Page.tsx', before: 'One', after: 'Two' };
  for (const [file, before] of [
    ['/outside.ts', ''],
    ['src/../outside.ts', ''],
    ['a\\b.ts', ''],
    ['README.md', ''],
    ['page.css', 'a'],
    ['page.css', ''],
    ['missing.ts', 'old'],
    ['Page.tsx', 'One'],
  ]) {
    const text = JSON.stringify({
      edits: [first, { file, before, after: 'x' }],
    });
    assert.throws(() => applyChanges(text, sources));
    assert.deepEqual(sources, original);
  }
  assert.throws(() => applyChanges('explanation before the JSON', sources));
  assert.throws(() =>
    applyChanges(JSON.stringify({ edits: [{ ...first, after: 1 }] }), sources)
  );
});

test('change errors identify the affected file without disclosing source content', () => {
  const edits = [{ file: 'Page.tsx', before: 'missing', after: 'replacement' }];
  const text = JSON.stringify({ edits });
  assert.throws(() => applyChanges(text, {}), {
    message:
      'The editor has no source file named Page.tsx. Check the filename or leave “before” empty to create the file.',
  });
  assert.throws(() => applyChanges(text, { 'Page.tsx': 'private code' }), {
    message:
      'Could not match the edit in Page.tsx exactly once. Share the latest code and try again.',
  });
});

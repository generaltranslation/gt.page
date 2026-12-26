import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { RuleDraft } from '../src/remix/ruleTools.ts';

const {
  module: { RulePreview },
} = await runnerImport<typeof import('../src/workspace/RulePreview.tsx')>(
  './src/workspace/RulePreview.tsx',
  { configFile: false }
);

function render(matches: RuleDraft['matches']) {
  const preview: RuleDraft = {
    id: 'preview-1',
    previous: null,
    rule: {
      id: 'no-haste',
      name: 'Haste',
      description: 'Slow down.',
      color: '#ff8800',
      source: 'function detect() { /* <script> */ return []; }',
    },
    sample: '🦊 Fast fox.\n<fox>',
    matches,
  };
  return renderToStaticMarkup(createElement(RulePreview, { preview }));
}

test('overlapping matches render once without changing offsets, count or sample text', () => {
  const matches = [
    { start: 6, end: 11 },
    { start: 3, end: 8 },
    { start: 3, end: 4 },
  ];
  const copy = structuredClone(matches);
  const html = render(matches);
  assert.deepEqual(matches, copy);
  assert.match(html, /3 matches/);
  assert.match(
    html,
    /🦊 <mark class="gt-issue">Fast fox<\/mark>\.\n&lt;fox&gt;/
  );
  assert.match(html, /--mark:#ff8800/);
});

test('sample and source render as text with code initially closed', () => {
  const none = render([]);
  assert.match(none, /0 matches/);
  assert.doesNotMatch(none, /<mark|<script>|<details open/);
  assert.match(none, /<details><summary>Rule code<\/summary>/);
  assert.match(none, /&lt;script&gt;/);
  const single = render([{ start: 0, end: 2 }]);
  assert.match(single, /1 match</);
  assert.match(single, /<mark class="gt-issue">🦊<\/mark>/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { defaultSettings } from '../src/library/settings.ts';

test('the header shows only the word count and the color-coded grade', async () => {
  const {
    module: { Writing },
  } = await runnerImport<typeof import('../src/editor/Writing.tsx')>(
    './src/editor/Writing.tsx',
    { configFile: false }
  );
  function stats(words: number, score: number) {
    return renderToStaticMarkup(
      createElement(Writing, {
        report: {
          counts: { words, sentences: 17, letters: words * 5 },
          score,
          issues: [],
        },
        settings: defaultSettings,
        onSettings() {},
        select() {},
      })
    );
  }
  assert.match(stats(0, 0), />0 words</);
  assert.match(stats(1, 1), />1 word</);
  assert.match(stats(12345, 10), />12,345 words</);
  for (const [score, level, color] of [
    [5, 'Very easy', '#2c946f'],
    [8, 'Easy', '#2c946f'],
    [10, 'Moderate', '#eaa23c'],
    [14, 'Difficult', '#e7674d'],
  ] as const) {
    const html = stats(227, score);
    assert.doesNotMatch(html, /sentences|min read|reading time/i);
    const button = html.slice(0, html.indexOf('</button>'));
    assert.ok(button.includes('Grade ' + score + ' · ' + level));
    assert.ok(button.includes('background-color:' + color));
    const gauge = html.split('class="gauge"')[1]!.split('</div>')[0]!;
    assert.equal(gauge.split('background-color:' + color).length - 1, score);
  }
});

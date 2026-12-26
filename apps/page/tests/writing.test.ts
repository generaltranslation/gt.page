import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'postcss';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { PageProps } from '../src/editor/Page.tsx';
import type { EditorView } from 'prosemirror-view';
import { noteSpacing } from '../src/editor/noteLayout.ts';
import { analyze } from '../src/grading/analyze.ts';

const props: PageProps = {
  doc: { id: 'draft', title: '', content: { type: 'doc' } },
  panel: false,
  writingWidth: 300,
  settings: { target: 'NORMAL', disabled: [] },
  onWritingWidth() {},
  onPanel() {},
  onChange() {},
  onSettings() {},
};

test('the header offers writing analysis without a footer or provisional counts', async () => {
  const { module } = await runnerImport<
    typeof import('../src/editor/Page.tsx')
  >('./src/editor/Page.tsx', { configFile: false });
  const html = renderToStaticMarkup(
    createElement(module.default, {
      ...props,
      renderStats: (stats) => createElement('header', null, stats),
    })
  );
  assert.match(html, /<header><div class="doc-stats" inert="">/);
  assert.match(html, /Writing analysis/);
  assert.doesNotMatch(html, /<footer|words|sentences|min read|Grade |·/);
  const standalone = renderToStaticMarkup(createElement(module.default, props));
  assert.match(standalone, /editor-top.*grade-button.*scroll-page/s);
  assert.doesNotMatch(standalone, /<footer/);
});

test('the indicator reserves space while hidden and anchors its popover to the grade button', () => {
  const sheet = parse(readFileSync('src/editor/page.css', 'utf8'));
  const styles = new Map<string, string>();
  sheet.walkRules(/^\.(doc-stats|grade-button|writing)\b/, (rule) => {
    rule.walkDecls((decl) => {
      styles.set(rule.selector + ' ' + decl.prop, decl.value);
    });
  });
  assert.equal(styles.get('.doc-stats[inert] > * visibility'), 'hidden');
  assert.ok(styles.has('.doc-stats min-width'));
  const anchor = styles.get('.grade-button anchor-name');
  assert.ok(anchor?.startsWith('--'));
  assert.ok(styles.get('.writing top')?.includes(`anchor(${anchor} bottom,`));
  assert.ok(styles.get('.writing right')?.includes(`anchor(${anchor} right,`));
});

test('the indicator stays hidden until the first report, even for an empty draft', async () => {
  const { module } = await runnerImport<
    typeof import('../src/editor/Writing.tsx')
  >('./src/editor/Writing.tsx', { configFile: false });
  const summary = { ...props, select() {} };
  const pending = renderToStaticMarkup(
    createElement(module.Writing, { ...summary, report: undefined })
  );
  assert.match(pending, /class="doc-stats" inert=""/);
  assert.match(pending, /Suggestions/);
  assert.match(pending, /popover="auto"/);
  assert.doesNotMatch(pending, /<aside/);
  assert.doesNotMatch(pending, /Grade |tally|No suggestions/);

  const report = analyze({
    settings: props.settings,
    snapshot: { text: '', runs: [] },
  });
  const empty = renderToStaticMarkup(
    createElement(module.Writing, { ...summary, report })
  );
  assert.match(empty, /class="doc-stats"><span class="word-count">0 words</);
  assert.match(empty, /class="grade-label">Readability</);
  assert.match(empty, /class="tally">0</);
  assert.match(empty, /No suggestions right now/);

  const ready = renderToStaticMarkup(
    createElement(module.Writing, {
      ...summary,
      report: { ...report, words: 2, score: 3 },
    })
  );
  assert.match(ready, /class="doc-stats"><span class="word-count">2 words</);
  assert.match(ready, /class="grade-label">Grade 3</);
});

test('stack overlapping suggestions and use gaps to realign with later lines', () => {
  assert.deepEqual(noteSpacing([], [], 8), []);
  const anchors = [100, 100, 130, 440];
  const heights = [68, 80, 72, 68];
  assert.deepEqual(noteSpacing(anchors, heights, 8), [100, 0, 0, 96]);
  assert.deepEqual(noteSpacing(anchors, heights, 8, 1), [24, 0, 0, 172]);
  assert.deepEqual(noteSpacing(anchors, heights, 8, 2), [0, 0, 0, 196]);
});

test('custom rules appear in the suggestion list and on the corresponding margin notes', async () => {
  const {
    module: { Writing },
  } = await runnerImport<typeof import('../src/editor/Writing.tsx')>(
    './src/editor/Writing.tsx',
    { configFile: false }
  );
  const {
    module: { WritingNotes },
  } = await runnerImport<typeof import('../src/editor/WritingNotes.tsx')>(
    './src/editor/WritingNotes.tsx',
    { configFile: false }
  );
  const rule = {
    id: 'custom-openings',
    name: 'Weak openings',
    description: 'Consider <cutting> the first word.',
    color: '#13a2db',
  };
  const settings = { ...props.settings, rules: [rule] };
  const report = analyze({
    settings,
    snapshot: { text: 'Foxes run.', runs: [{ start: 0, pos: 1 }] },
  });
  report.issues.push({ type: rule.id, from: 1, to: 6, text: 'Foxes' });
  const summary = renderToStaticMarkup(
    createElement(Writing, { ...props, settings, report, select() {} })
  );
  assert.match(summary, /Weak openings<\/span><span class="tally">1</);
  assert.match(summary, /--mark:#13a2db/);
  const notes = renderToStaticMarkup(
    createElement(WritingNotes, {
      rules: settings.rules,
      report,
      selected: report.issues.length - 1,
      select() {},
      view: {} as EditorView,
      paper: { current: null },
    })
  );
  assert.match(
    notes,
    /--mark:#13a2db.*aria-current="true".*Weak openings.*“Foxes”/
  );
  assert.match(notes, /Consider &lt;cutting&gt; the first word/);

  const failed = renderToStaticMarkup(
    createElement(Writing, {
      ...props,
      settings,
      report: { ...report, issues: [], ruleErrors: [rule.id] },
      select() {},
    })
  );
  assert.match(failed, /One custom rule couldn’t run/);
  assert.doesNotMatch(failed, /No suggestions/);
});

test('each match gets its own card in document order, including repeats', async () => {
  const { module } = await runnerImport<
    typeof import('../src/editor/WritingNotes.tsx')
  >('./src/editor/WritingNotes.tsx', { configFile: false });
  const report = analyze({
    settings: props.settings,
    snapshot: {
      text: 'We are really sure. He ran quickly. We are very late. We are really tired.',
      runs: [{ start: 0, pos: 1 }],
    },
  });
  const html = renderToStaticMarkup(
    createElement(module.WritingNotes, {
      report,
      selected: 2,
      select() {},
      view: {} as EditorView,
      paper: { current: null },
    })
  );
  assert.equal(html.match(/<button /g)?.length, report.issues.length);
  assert.equal(html.match(/aria-current="true"/g)?.length, 1);
  assert.doesNotMatch(html, /Next suggestion|Previous suggestion|[0-9]\/[0-9]/);
  const matches = Array.from(
    html.matchAll(/class="note-quote">“([^<]+)”/g),
    (match) => match[1]
  );
  assert.deepEqual(matches, [
    'really',
    'ran quickly',
    'quickly',
    'very',
    'really',
  ]);
});

test('showing suggestions does not mount a Writing sidebar or divider', async () => {
  const { module } = await runnerImport<
    typeof import('../src/editor/Page.tsx')
  >('./src/editor/Page.tsx', { configFile: false });
  const html = renderToStaticMarkup(
    createElement(module.default, { ...props, panel: true })
  );
  assert.match(html, /data-suggestions/);
  assert.doesNotMatch(html, /<aside|sidebar-handle/);
});

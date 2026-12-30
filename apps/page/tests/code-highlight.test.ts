import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { history, undoDepth } from 'prosemirror-history';
import {
  EditorState,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { codeHighlight } from '../src/editor/codeHighlight.ts';
import {
  maxCodeTokens,
  validCodeBlocks,
  type CodeBlock,
  type CodeToken,
  type HighlightCode,
} from '../src/editor/codeBlocks.ts';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { schema } from '../src/editor/schema.ts';
import { defaultSettings } from '../src/library/settings.ts';
import { createSyntaxHighlighter } from '../src/workspace/syntax.ts';

test('server rendering a saved Markdown draft does not mount code or request tokens', async (t) => {
  const { module } = await runnerImport<
    typeof import('../src/editor/Page.tsx')
  >('./src/editor/Page.tsx', { configFile: false });
  const highlightCode = t.mock.fn(async () => []);
  const content = parseMarkdown(
    '~~~js\nconst example = 1\n~~~',
    'md'
  )!.toJSON();
  const html = renderToStaticMarkup(
    createElement(module.default, {
      doc: { id: 'draft', title: '', content },
      panel: false,
      writingWidth: 300,
      settings: defaultSettings,
      onChange() {},
      onPanel() {},
      onSettings() {},
      onWritingWidth() {},
      highlightCode,
    })
  );
  assert.match(html, /writing-surface/);
  assert.doesNotMatch(html, /const example|code-token|ProseMirror/);
  assert.equal(highlightCode.mock.callCount(), 0);
});

test('Shiki loads on demand and returns both docs colors at original UTF-16 offsets', async () => {
  let loads = 0;
  const highlight = createSyntaxHighlighter(async () => {
    loads++;
    const wasm = await readFile(
      new URL(import.meta.resolve('shiki/onig.wasm'))
    );
    return new Response(wasm, {
      headers: { 'Content-Type': 'application/wasm' },
    });
  });
  for (const lang of [
    'unknown-language',
    'constructor',
    '__proto__',
    '../js',
  ]) {
    assert.deepEqual(await highlight([{ lang, text: 'const x = 1' }]), [[]]);
  }
  assert.equal(loads, 0);

  const text = '// 🌲\n\nconst x = "<button>";';
  const [js, ts, unknown] = await highlight([
    { lang: 'js', text },
    { lang: 'typescript', text },
    { lang: 'unknown', text },
  ]);
  assert.deepEqual(unknown, []);
  for (const spans of [js, ts]) {
    assert.ok(spans);
    const colors = new Map(
      spans.map(({ from, to, color }) => [text.slice(from, to), color])
    );
    assert.equal(colors.get('const'), 'light-dark(#D73A49,#F97583)');
    assert.equal(colors.get('"<button>"'), 'light-dark(#032F62,#9ECBFF)');
  }
  const [alias, shell, http] = await highlight([
    { lang: 'ts', text },
    { lang: 'sh', text: 'pnpm add gt-react' },
    { lang: 'http', text: 'GET /api HTTP/1.1' },
  ]);
  assert.deepEqual(alias, ts);
  assert.ok(shell?.length);
  assert.equal(http?.[0]?.to, 3);
  assert.notEqual(http?.[0]?.color, http?.[1]?.color);
  const dense = Array(20).fill({
    lang: 'json',
    text: '[\n' + '42,\n'.repeat(256) + ']',
  });
  const batch = await highlight(dense);
  assert.ok(batch.length < dense.length);
  assert.equal(batch.flat().length, maxCodeTokens);
  assert.equal(loads, 1);
});

function mount(t: TestContext, source: string, highlight: HighlightCode) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const plugin = codeHighlight(highlight);
  const doc = parseMarkdown(source, 'md')!;
  const view = {
    state: EditorState.create({ doc, plugins: [plugin, history()] }),
    dispatch(tr: Transaction) {
      const prev = view.state;
      view.state = prev.apply(tr);
      mounted.update?.(view, prev);
    },
  } as EditorView;
  const mounted = plugin.spec.view!(view);
  const destroy = () => mounted.destroy?.();
  t.after(destroy);
  function marks() {
    return plugin
      .getState(view.state)!
      .decorations.find()
      .map(({ from, to }) => view.state.doc.textBetween(from, to));
  }
  async function tick(ms = 100) {
    t.mock.timers.tick(ms);
    await Promise.resolve();
  }
  return { view, doc, marks, tick, destroy };
}

test('prose, inline code, unlabeled fences, plain text and oversized blocks leave the worker cold', async (t) => {
  const source = [
    'Text with `inline` code.',
    '~~~\nuntagged\n~~~',
    '~~~text\nplain\n~~~',
    '~~~ts\n~~~',
    '~~~ts\n' + 'x'.repeat(40_000) + '\n~~~',
  ].join('\n\n');
  const jobs = t.mock.fn(async () => []);
  const { view, tick } = mount(t, source, jobs);
  await tick();
  view.dispatch(view.state.tr.insertText('More ', 1));
  await tick();
  assert.equal(jobs.mock.callCount(), 0);
});

const keyword = { from: 0, to: 5, color: 'red' };

test('fences stay editable, preserve metadata and shift through prose edits without new jobs', async (t) => {
  const jobs: CodeBlock[][] = [];
  const { view, doc, marks, tick } = mount(
    t,
    'Prose\n\n> ~~~TS title="a.ts"\n> const a = 1\n> ~~~\n\n~~~js\nconst b = 2\n~~~',
    async (blocks) => {
      jobs.push(blocks);
      return blocks.map(() => [keyword]);
    }
  );
  const selection = view.state.selection;
  assert.equal(jobs.length, 0);
  await tick(0);
  assert.deepEqual(jobs, [
    [
      { lang: 'ts', text: 'const a = 1' },
      { lang: 'js', text: 'const b = 2' },
    ],
  ]);
  assert.deepEqual(marks(), ['const', 'const']);
  assert.equal(view.state.doc, doc);
  assert.equal(view.state.selection, selection);
  assert.equal(undoDepth(view.state), 0);
  assert.equal(doc.child(1).child(0).attrs.info, 'TS title="a.ts"');

  view.dispatch(view.state.tr.insertText('Before ', 1));
  assert.deepEqual(marks(), ['const', 'const']);
  await tick();
  view.dispatch(
    view.state.tr.setSelection(TextSelection.atEnd(view.state.doc))
  );
  await tick();
  assert.equal(jobs.length, 1);
  view.dispatch(view.state.tr.insertText('0'));
  view.dispatch(view.state.tr.insertText('1'));
  assert.equal(jobs.length, 1);
  await tick();
  assert.deepEqual(jobs[1], [{ lang: 'js', text: 'const b = 201' }]);
  view.dispatch(
    view.state.tr.setBlockType(
      view.state.selection.from,
      undefined,
      schema.nodes.paragraph
    )
  );
  await tick();
  assert.deepEqual(marks(), ['const']);
  assert.equal(jobs.length, 2);
});

test('late results do not color newer code or update a destroyed editor', async (t) => {
  const jobs: ((tokens: CodeToken[][]) => void)[] = [];
  const { view, marks, tick, destroy } = mount(
    t,
    '~~~js\nconst answer = 42\n~~~',
    () => new Promise((resolve) => jobs.push(resolve))
  );
  await tick();
  view.dispatch(view.state.tr.insertText('let', 1, 6));
  await tick();
  assert.equal(jobs.length, 1);
  jobs[0]!([[keyword]]);
  await tick();
  assert.deepEqual(marks(), []);
  await tick();
  assert.equal(jobs.length, 2);
  destroy();
  jobs[1]!([[{ ...keyword, to: 3 }]]);
  await tick();
  assert.deepEqual(marks(), []);
});

test('pasted fences start immediately and a failed worker leaves the draft editable', async (t) => {
  const jobs = t.mock.fn(async () => {
    throw Error('Worker unavailable');
  });
  const { view, marks, tick } = mount(t, 'Title', jobs);
  await tick(0);
  const block = schema.node('code_block', { info: 'ts' }, schema.text('let x'));
  view.dispatch(
    view.state.tr
      .insert(view.state.doc.content.size, block)
      .setMeta('paste', true)
  );
  await tick(0);
  assert.equal(jobs.mock.callCount(), 1);
  assert.deepEqual(marks(), []);
  view.dispatch(
    view.state.tr.insertText(' = 1', view.state.doc.content.size - 1)
  );
  assert.equal(view.state.doc.lastChild?.textContent, 'let x = 1');
});

test('the preview accepts only bounded code requests', () => {
  assert.ok(validCodeBlocks([{ lang: 'tsx', text: '<Button/>' }]));
  for (const invalid of [
    null,
    {},
    [null],
    [{ lang: 'ts', text: 42 }],
    [{ lang: 'js', text: 'a'.repeat(40_000) }],
    Array(120).fill({ lang: 'ts', text: 'x'.repeat(1000) }),
  ]) {
    assert.equal(validCodeBlocks(invalid), false);
  }
});

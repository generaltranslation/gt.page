import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext, runInNewContext } from 'node:vm';
import { analyze } from '../src/grading/analyze.ts';
import type { GradeResponse, Request } from '../src/grading/document.ts';
import { compile, type Sources } from '../src/remix/compiler.ts';

test('the preview and its isolated worker use the public grader packages offline', async (t) => {
  const files: Sources = {};
  for (const dir of ['editor', 'grading']) {
    for (const filename of readdirSync('src/' + dir)) {
      files[(dir === 'editor' ? '' : 'grading/') + filename] = readFileSync(
        'src/' + dir + '/' + filename,
        'utf8'
      );
    }
  }
  const vendor = t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.equal(path, '/vendor.js');
    return new Response(readFileSync('public/vendor.js', 'utf8'));
  });
  const first = await compile(files);
  const surfaces = files['surfaces.css'];
  assert.ok(surfaces);
  const page = files['page.css'];
  assert.ok(page);
  assert.ok(first.css.includes(page));
  assert.ok(first.css.includes(surfaces));
  assert.doesNotMatch(first.js, /import\.meta\.url/);
  assert.match(first.js, /new Worker\(url\)/);
  assert.doesNotMatch(first.js, /gt-grader\.ts/);
  const changed = await compile({
    ...files,
    'page.css': '.paper {color:blue}',
    'Page.tsx': 'export { analyze as default } from "./grading/analyze.ts"',
  });
  assert.ok(changed.css.includes('.paper {color:blue}'));
  assert.ok(changed.css.includes(surfaces));
  assert.ok(!changed.css.includes(page));
  const request: Request = {
    snapshot: {
      text: 'The museum will offer free admission to all visitors on Saturday morning.\nIt was quickly reviewed.',
      opaque: [],
      runs: [{ start: 0, pos: 1 }],
    },
    settings: {
      target: { hard: 8, veryHard: 11 },
      disabled: ['english.adverb'],
    },
  };
  // Capture the real worker blob before its object URL is revoked. The
  // worker must be able to run with no frame, DOM or preexisting registry.
  const frame = {
    document: { documentElement: { style: {} }, createElement: () => ({}) },
    navigator: { userAgent: 'test', platform: 'test' },
    request,
    URL,
    Blob,
    Worker: class {
      source;
      constructor(url: string) {
        this.source = resolveObjectURL(url);
      }
    },
  };
  assert.equal(
    runInNewContext(first.js + '\n;typeof Page', { ...frame }),
    'function'
  );
  const [preview, workerBlob] = runInNewContext(
    changed.js + '\n;[Page(request), createGradingWorker().source]',
    { ...frame }
  );
  assert.deepEqual(structuredClone(preview), analyze(request));
  assert.ok(workerBlob instanceof Blob);
  const responses: GradeResponse[] = [];
  const worker = createContext({
    self: {
      postMessage: (reply: GradeResponse) =>
        responses.push(structuredClone(reply)),
    },
    request,
    AbortController,
    queueMicrotask,
    setTimeout,
    clearTimeout,
  });
  const packages = runInContext(
    (await workerBlob.text()) +
      `
    self.onmessage({data: {id: 1, settings: request.settings, text: request.snapshot.text, opaque: []}});
    self.onmessage({data: {id: 2, edit: {from: 0, to: 0, insert: '🌲 '}}});
    Object.keys(vendor).sort();
  `,
    worker
  );
  assert.deepEqual([...packages], ['gt-grader', 'gt-grader/plugins']);
  assert.deepEqual(
    responses.map(({ id }) => id),
    [1, 2]
  );
  assert.deepEqual(
    responses[0]?.result.issues.map(({ type }) => type),
    ['difficulty.hard', 'english.passive']
  );
  const edited = analyze({
    ...request,
    snapshot: { ...request.snapshot, text: '🌲 ' + request.snapshot.text },
  });
  assert.deepEqual(responses[1]?.result, {
    score: edited.score,
    counts: edited.counts,
    issues: edited.issues.map(({ type, from, to }) => ({
      type,
      range: { start: from - 1, end: to - 1 },
    })),
  });
  const ranges = await runInContext(
    `new Promise(resolve => {
      self.postMessage = resolve;
      self.onmessage({data: {blocks: [{format: 'yaml', source: 'name: Hello world'}]}});
    })`,
    worker
  );
  assert.deepEqual(structuredClone(ranges), [[{ start: 6, end: 17 }]]);
  const custom = await compile({
    'Page.tsx': `
      import { Grader } from 'gt-grader';
      import { definePlugin, type Issue } from 'gt-grader/plugins';
      type Tags = { mark: null };
      const tag = definePlugin<Tags>()({
        name: 'tag',
        mode: 'sync',
        scope: 'word',
        run: ({ range }): Issue<Tags>[] => [{ type: 'mark', range }],
      });
      export default () => new Grader({
        plugins: [tag],
        scoring: { document: ({ issues }) => issues.length + 1 },
      }).grade('Hello again.');
    `,
  });
  const result = runInNewContext(custom.js + '\n;Page()', frame);
  assert.equal(result.score, 3);
  assert.equal(result.issues[0]?.type, 'tag.mark');
  assert.equal(vendor.mock.callCount(), 1);
  await assert.rejects(compile({ 'Page.tsx': 'const nope = <' }));
});

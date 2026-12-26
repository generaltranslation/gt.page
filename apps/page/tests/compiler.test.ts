import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { compile, type Sources } from '../src/remix/compiler.ts';

test('compiles the standalone scorer, worker and UI without using the host environment', async (t) => {
  const files: Sources = {
    'gt-grader.ts': readFileSync(
      new URL(import.meta.resolve('gt-grader/grade.ts')),
      'utf8'
    ),
  };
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
    return new Response('// test registry\n');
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
  assert.match(first.js, /class Grader/);
  const changed = await compile({
    ...files,
    'page.css': '.paper {color:blue}',
  });
  assert.ok(changed.css.includes('.paper {color:blue}'));
  assert.ok(changed.css.includes(surfaces));
  assert.ok(!changed.css.includes(page));
  assert.equal(vendor.mock.callCount(), 1);
  await assert.rejects(compile({ 'Page.tsx': 'const nope = <' }));
});

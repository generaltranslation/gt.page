import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, type TransformCache } from '../src/remix/compiler.ts';

test('CSS previews reuse unchanged transforms and never return stale modules', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('// vendor'));
  const cache: TransformCache = new Map();
  const sources = {
    'Page.tsx': 'export default () => <p>Draft</p>',
    'unused.ts': "export const unused = 'oldModule';",
    'page.css': '.paper {color: blue}',
  };
  const first = await compile(sources, cache);
  const page = cache.get('Page.tsx');
  assert.ok(page);
  const restyled = await compile(
    { ...sources, 'page.css': '.paper {color: red}' },
    cache
  );
  assert.equal(cache.get('Page.tsx'), page);
  assert.equal(first.js, restyled.js);
  assert.equal(restyled.css, '.paper {color: red}');
  await assert.rejects(compile({ 'Page.tsx': 'const bad = <' }, cache));
  const revised = { 'Page.tsx': 'export default () => <p>Revised</p>' };
  const changed = await compile(revised, cache);
  assert.doesNotMatch(changed.js, /Draft|oldModule/);
  assert.match(changed.js, /Revised/);
  assert.deepEqual(changed, await compile(revised));
});

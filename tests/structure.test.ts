import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

test('the src root only contains router entry points and feature directories', () => {
  const extras = readdirSync('src', { withFileTypes: true })
    .filter(
      (item) => item.isFile() && /\.(?:[cm]?[jt]sx?|css)$/.test(item.name)
    )
    .map((item) => item.name)
    .filter((name) => name !== 'router.tsx' && name !== 'routeTree.gen.ts');
  assert.deepEqual(
    extras,
    [],
    'Move these modules into their owning feature: ' + extras.join(', ')
  );
});

test('the virtual source globs include every editor and grading module', () => {
  for (const dir of ['editor', 'grading']) {
    const extensions = dir === 'editor' ? /\.(?:tsx?|css)$/ : /\.ts$/;
    for (const item of readdirSync('src/' + dir, { withFileTypes: true })) {
      if (!item.isDirectory() && !/\.(?:[cm]?[jt]sx?|css)$/.test(item.name))
        continue;
      assert.ok(
        item.isFile() && extensions.test(item.name),
        dir + '/' + item.name + ' is missing from the sandbox source set'
      );
    }
  }
});

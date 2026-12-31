import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ancestors,
  indexGitHubPaths,
  treeWindow,
} from '../src/library/githubPaths.ts';

test('repository paths group nested folders first with natural order and stable keyboard positions', () => {
  const rows = indexGitHubPaths([
    'README.md',
    'notes/chapter10.md',
    'notes/chapter2.md',
    'notes/archive/draft.markdown',
    'notes/chapter2.md',
    'guide/setup.mdx',
  ]);
  assert.deepEqual(
    rows(new Set(), '').map(({ path }) => path),
    ['guide', 'notes', 'README.md']
  );
  const visible = rows(ancestors(['notes/archive/draft.markdown']), '');
  assert.deepEqual(
    visible.map(({ path, level, position, size }) => [
      path,
      level,
      position,
      size,
    ]),
    [
      ['guide', 1, 1, 3],
      ['notes', 1, 2, 3],
      ['notes/archive', 2, 1, 3],
      ['notes/archive/draft.markdown', 3, 1, 1],
      ['notes/chapter2.md', 2, 2, 3],
      ['notes/chapter10.md', 2, 3, 3],
      ['README.md', 1, 3, 3],
    ]
  );
  assert.deepEqual(
    rows(new Set(['notes/archive']), '').map(({ path }) => path),
    ['guide', 'notes', 'README.md']
  );
});

test('path search includes files from closed folders and disambiguates identical names', () => {
  const files = [
    'docs/en/Quick Start.mdx',
    'docs/ja/Quick Start.mdx',
    'Readme.md',
  ];
  const rows = indexGitHubPaths(files);
  assert.deepEqual(
    rows(new Set(), 'quick start').map(({ path }) => path),
    files.slice(0, 2)
  );
  assert.deepEqual(rows(new Set(), '  START  /JA/  '), [
    { path: files[1], folder: false, level: 1, position: 1, size: 1 },
  ]);
  assert.deepEqual(rows(new Set(), 'no such file'), []);
  assert.deepEqual(ancestors(files), new Set(['docs', 'docs/en', 'docs/ja']));
});

test('large listings keep scroll windows small and retain the keyboard target', () => {
  const count = 20_000;
  const files = Array.from({ length: count }, (_, i) => 'guides/' + i + '.md');
  const rows = indexGitHubPaths(files);
  assert.equal(rows(new Set(), '').length, 1);
  assert.equal(rows(new Set(['guides']), '').length, count + 1);
  assert.equal(rows(new Set(), '19999')[0]?.path, files.at(-1));
  for (const focus of [0, 9_999, count - 1]) {
    const indices = treeWindow(count, 320, 10_000 * 32, 32, focus);
    assert.ok(indices.includes(focus));
    assert.ok(indices.includes(10_000) && indices.includes(10_009));
    assert.ok(indices.length <= 23);
    assert.equal(new Set(indices).size, indices.length);
  }
  assert.deepEqual(treeWindow(0, 320, 0, 32, 0), []);
  assert.deepEqual(treeWindow(3, 320, 0, 44, 2), [0, 1, 2]);
});

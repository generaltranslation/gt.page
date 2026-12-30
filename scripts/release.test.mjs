import assert from 'node:assert/strict';
import test from 'node:test';
import {
  releasePackages,
  requireRegistered,
  validateVersions,
} from './check-release-versions.mjs';

const grader = { name: 'gt-grader', version: '0.0.0', metadata: {} };
const core = { ...grader, name: '@gt-grader/core' };
const english = { ...grader, name: '@gt-grader/en' };
const metadata = {
  'dist-tags': { latest: '0.0.0' },
  versions: { '0.0.0': {} },
};
const tag = 'gt-grader@0.0.0';
const coreTag = '@gt-grader/core@0.0.0';

function tags(merged = [], head = []) {
  return { all: new Set(merged), merged: new Set(merged), head: new Set(head) };
}

test('all workspace projects are MIT and only the four grader packages release together', () => {
  releasePackages();
});

test('the first version supersedes an npm staging placeholder', () => {
  const staged = {
    'dist-tags': { latest: '0.0.0-stage' },
    versions: { '0.0.0-stage': {} },
  };
  validateVersions([{ ...grader, metadata: staged }, core, english], tags());
});

test('a complete release published by hand needs no tags', () => {
  validateVersions(
    [
      { ...grader, metadata },
      { ...core, metadata },
      { ...english, metadata },
    ],
    tags()
  );
});

test('stop before a partial release when a new package is not on npm', () => {
  const placeholder = { versions: { '0.0.0-stage': {} } };
  requireRegistered([
    { ...grader, metadata },
    { ...english, metadata: placeholder },
  ]);
  assert.throws(
    () => requireRegistered([{ ...grader, metadata }, english]),
    /Not on npm yet: @gt-grader\/en\./
  );
});

test('reject registry collisions, orphan tags and stale versions', () => {
  assert.throws(
    () => validateVersions([{ ...grader, metadata }, core, english], tags()),
    /already exists/
  );
  assert.throws(
    () => validateVersions([grader, core, english], tags([coreTag])),
    /absent/
  );
  const stale = { ...grader, metadata: { 'dist-tags': { latest: '0.0.1' } } };
  assert.throws(
    () => validateVersions([stale, core, english], tags()),
    /behind/
  );
});

test('retry a partial release only when every published package was tagged on this commit', () => {
  const partial = [{ ...grader, metadata }, { ...core, metadata }, english];
  const existing = [tag, coreTag];
  assert.throws(
    () => validateVersions(partial, tags(existing, [tag])),
    /partial release/
  );
  validateVersions(partial, tags(existing, existing));
  validateVersions(
    [
      { ...grader, metadata },
      { ...core, metadata },
      { ...english, metadata },
    ],
    tags([...existing, '@gt-grader/en@0.0.0'])
  );
});

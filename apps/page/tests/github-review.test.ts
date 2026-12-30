import assert from 'node:assert/strict';
import test from 'node:test';
import { readMarkdownFile } from '../src/library/documents.ts';
import { reviewGitHubFile } from '../src/library/githubReview.ts';

const original = '# Guide\r\n\r\n* Apple\r\n* Pear\r\n';
const file = {
  repo: 'alice/project',
  path: 'README.md',
  branch: 'main',
  sha: 'a'.repeat(40),
  text: original,
};

test('only review local edits against the imported version and the exact remote blob', async () => {
  const doc = await readMarkdownFile(
    file.path,
    original.replace('Guide', 'Changed')
  );
  const draft = { ...doc, githubSource: original };
  const result = await reviewGitHubFile(draft, file);
  assert.equal(result.kind, 'changes');
  assert.equal(result.target.sha, file.sha);
  assert.equal(result.unverified, false);
  assert.equal(result.text, original.replace('Guide', 'Changed'));
  assert.equal(result.lines.filter((line) => line.kind === 'added').length, 1);

  // The server could have written the commit even when the reply was lost.
  const remote = { ...file, text: result.text, sha: 'b'.repeat(40) };
  assert.equal((await reviewGitHubFile(draft, remote)).kind, 'current');
  const saved = { ...draft, githubSource: remote.text };
  assert.equal((await reviewGitHubFile(saved, remote)).kind, 'current');
  assert.equal((await reviewGitHubFile(saved, file)).kind, 'conflict');
});

test('a different upstream file blocks replacement and older drafts require confirmation', async () => {
  const draft = await readMarkdownFile(file.path, '# Local changes');
  const modified = { ...file, text: '# A different version' };
  const conflict = await reviewGitHubFile(
    { ...draft, githubSource: original },
    modified
  );
  assert.deepEqual(conflict, { kind: 'conflict', target: modified });
  const legacy = await reviewGitHubFile(draft, file);
  assert.equal(legacy.kind, 'changes');
  assert.equal(legacy.unverified, true);
});

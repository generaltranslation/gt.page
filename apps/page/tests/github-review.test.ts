import assert from 'node:assert/strict';
import test from 'node:test';
import { readMarkdownFile } from '../src/library/documents.ts';
import { githubFile, readGitHubFile } from '../src/library/github.ts';
import { reviewGitHubFile } from '../src/library/githubReview.ts';

const original = '# Guide\r\n\r\n* Apple\r\n* Pear\r\n';
const file = {
  repo: 'alice/project',
  path: 'README.md',
  branch: 'main',
  sha: 'a'.repeat(40),
  text: original,
};

test('a public import preserves the same original bytes as an authenticated read', async (t) => {
  const text = '\uFEFF' + original;
  t.mock.method(globalThis, 'fetch', async () => new Response(text));
  const link = githubFile(
    'https://github.com/alice/project/blob/main/README.md'
  );
  assert.ok(link);
  const draft = await readGitHubFile(link, new AbortController().signal);
  assert.equal(draft.githubSource, text);
  assert.equal(draft.content.content?.[0]?.type, 'heading');
  const result = await reviewGitHubFile(draft, { ...file, text });
  assert.equal(result.kind, 'current');
});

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

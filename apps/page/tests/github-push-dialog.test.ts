import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { GitHubEdit } from '../src/library/githubSync.ts';
import type { GitHubWorkspace } from '../src/library/githubWorkspace.ts';

const {
  module: { GitHubPush },
} = await runnerImport<typeof import('../src/workspace/GitHubPush.tsx')>(
  './src/workspace/GitHubPush.tsx',
  { configFile: false }
);
const source = { name: 'writer/manual', private: true, branch: 'main' };
const workspace: GitHubWorkspace = {
  source,
  login: 'writer',
  repo: source.name,
  branch: 'writer/gt-page/abc123',
  interval: 0,
};
const edit = {
  id: 'first',
  path: 'docs/intro.md',
  original: 'Before',
  text: 'After',
};
const added = {
  id: 'second',
  path: 'docs/<excerpt>.mdx',
  text: '<Note />',
};
function render(changes: GitHubEdit[], target: Partial<GitHubWorkspace> = {}) {
  return renderToStaticMarkup(
    createElement(GitHubPush, {
      workspace: { ...workspace, ...target },
      changes,
      submit: () => assert.fail('Review must not push'),
      close() {},
    })
  );
}

test('review names the new branch, shows every diff, and starts on Cancel', () => {
  const html = render([edit, added], { base: source.branch });
  assert.match(html, /<dialog\b[^>]*role="alertdialog"[^>]*data-destructive/);
  assert.match(html, /Push 2 files in one commit/);
  assert.match(html, /@writer/);
  assert.match(html, /writer\/manual/);
  assert.match(html, /writer\/gt-page\/abc123/);
  assert.match(html, /creates the branch from main/);
  assert.match(html, /docs\/intro.md/);
  assert.match(html, /data-line="removed">− Before/);
  assert.match(html, /data-line="added">\+ After/);
  assert.match(html, /docs\/&lt;excerpt&gt;.mdx/);
  assert.match(html, /New file/);
  assert.match(html, /data-line="added">\+ &lt;Note \/&gt;/);
  assert.match(html, /value="Update 2 files with GT Page"/);
  assert.match(html, /type="submit".*Push changes.*>Pushing<\/span>/s);
  assert.doesNotMatch(html, /type="submit"[^>]*disabled|CI checks/);
});

test('a pull request warns about CI and identifies the upstream and fork', () => {
  const html = render([edit], {
    repo: 'contributor/fork',
    branch: 'docs/intro',
    pull: { repo: source.name, number: 12345, title: 'Add a guide' },
  });
  assert.match(html, /contributor\/fork/);
  assert.match(html, /docs\/intro/);
  assert.match(
    html,
    /pull request writer\/manual#12345 and may start CI checks/
  );
  assert.match(html, /value="Update intro.md"/);
  assert.doesNotMatch(html, /creates the branch/);
});

test('an empty new file can be reviewed while no changes only offers Done', () => {
  const one = render([{ ...added, text: '' }]);
  assert.match(one, /Empty file/);
  assert.match(one, /value="Add &lt;excerpt&gt;.mdx"/);
  const none = render([]);
  assert.match(none, /No changes to push/);
  assert.match(none, /type="submit"[^>]*>Done/);
  assert.doesNotMatch(
    none,
    /Push changes|<input|data-destructive|data-dismiss/
  );
});

test('manual updates to a published workspace also identify the PR and CI risk', () => {
  const html = render([edit], { project: true, published: 1042 });
  assert.match(
    html,
    /branch for pull request writer\/manual#1042 may start CI checks/
  );
});

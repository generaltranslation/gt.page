import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { createIntegrations } from '../src/library/integrations.ts';
import { makeDocument } from '../src/library/documents.ts';
import type { Mode } from '../src/workspace/Dialog.tsx';
import type { GitHubReview } from '../src/library/githubReview.ts';

const doc = makeDocument('First draft');

const commands: Record<Mode, string> = {
  rename: 'Rename',
  history: 'Save snapshot',
  delete: 'Delete',
};

test('each dialog has an enabled default submit button for Enter', async () => {
  const {
    module: { Dialog, modes },
  } = await runnerImport<typeof import('../src/workspace/Dialog.tsx')>(
    './src/workspace/Dialog.tsx',
    { configFile: false }
  );
  for (const mode of modes) {
    const html = renderToStaticMarkup(
      createElement(Dialog, {
        mode,
        doc,
        close() {},
        apply() {},
        remove: async () => {},
      })
    );
    assert.match(html, /<dialog\b[^>]*><form\b/, mode);
    // Enter in a single-line field activates the first submit button in DOM order.
    const primary = html.match(
      /<button\b[^>]*type="submit"[^>]*>.*?<\/button>/s
    )?.[0];
    assert.ok(primary, mode + ' needs a primary button with type="submit"');
    assert.doesNotMatch(primary, /\bdisabled\b/, mode);
    assert.equal(primary.replace(/<[^>]+>/g, '').trim(), commands[mode], mode);
  }
});

test('the Google discard confirmation exposes the correct Enter command', async () => {
  const {
    module: { GoogleDiscardDialog },
  } = await runnerImport<typeof import('../src/workspace/GoogleDocs.tsx')>(
    './src/workspace/GoogleDocs.tsx',
    { configFile: false }
  );
  const html = renderToStaticMarkup(
    createElement(GoogleDiscardDialog, {
      title: '<Title>',
      close() {},
      submit() {},
    })
  );
  assert.match(html, /<dialog\b[^>]*><form\b/);
  assert.equal(
    html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1],
    'Discard edits'
  );
  assert.match(html, /&lt;Title&gt;/);
});

test('folder actions have Enter commands and exclude invalid destinations', async () => {
  const {
    module: { FolderDialog },
  } = await runnerImport<typeof import('../src/workspace/FolderDialog.tsx')>(
    './src/workspace/FolderDialog.tsx',
    { configFile: false }
  );
  const folders = [
    { path: 'Notes', files: [doc.id] },
    { path: 'Notes/Ideas', files: [] },
    { path: 'Other', files: [] },
  ];
  for (const [action, command] of [
    [{ mode: 'new', path: '' }, 'Create'],
    [{ mode: 'rename', path: 'Notes' }, 'Rename'],
    [{ mode: 'move', path: 'Notes' }, 'Move'],
    [
      { mode: 'move', path: 'Notes', file: { id: doc.id, title: doc.title } },
      'Move',
    ],
  ] as const) {
    const html = renderToStaticMarkup(
      createElement(FolderDialog, {
        action,
        folders,
        close() {},
        save() {},
        move() {},
      })
    );
    assert.match(html, /<dialog\b[^>]*><form\b/);
    assert.equal(
      html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1],
      command
    );
    if (action.mode === 'move') {
      assert.match(html, /aria-label="Destination folder"/);
      assert.match(html, /<option value="Other">/);
      assert.equal(html.includes('value="Notes/Ideas"'), 'file' in action);
    } else {
      assert.match(html, /aria-label="Folder name"/);
    }
  }
});

test('GitHub review submits only a verified change and escapes source text', async () => {
  const {
    module: { CommitForm },
  } = await runnerImport<typeof import('../src/workspace/GitHubDialog.tsx')>(
    './src/workspace/GitHubDialog.tsx',
    { configFile: false }
  );
  const target = {
    repo: 'owner/project',
    path: 'docs/page.mdx',
    branch: 'docs/update',
    sha: 'a'.repeat(40),
    text: 'Original',
  };
  const review: GitHubReview = {
    kind: 'changes',
    target,
    text: '<Note />',
    lines: [{ kind: 'added', text: '<Note />' }],
    unverified: false,
  } as const;
  const props = {
    name: 'page.mdx',
    login: 'writer',
    busy: false,
    error: '',
    close() {},
    disconnect() {},
    submit() {},
  };
  function form(data: GitHubReview, overrides = {}) {
    return renderToStaticMarkup(
      createElement(CommitForm, { ...props, ...overrides, review: data })
    );
  }
  const html = form(review);
  assert.match(html, /<dialog\b[^>]*><form\b/);
  assert.match(html, /owner\/project/);
  assert.match(html, /docs\/update/);
  assert.match(html, /docs\/page.mdx/);
  assert.match(html, /&lt;Note \/&gt;/);
  assert.match(html, /value="Update page.mdx"/);
  assert.match(html, /type="submit" class="dark-button">Commit changes/);
  assert.match(form(review, { busy: true }), /type="submit"[^>]*disabled/);
  const legacy = form({ ...review, unverified: true });
  assert.match(legacy, /type="checkbox" required/);
  assert.match(legacy, /type="submit"[^>]*disabled/);
  for (const page of [
    form({ kind: 'current', target }),
    form({ kind: 'conflict', target }),
    form(review, { error: 'Review again' }),
  ])
    assert.doesNotMatch(page, /Commit changes/);
});

test('document links put the requested access step on Enter and keep Cancel separate', async () => {
  const {
    module: { DocumentLinkDialog },
  } = await runnerImport<
    typeof import('../src/workspace/DocumentLinkDialog.tsx')
  >('./src/workspace/DocumentLinkDialog.tsx', { configFile: false });
  for (const label of ['Connect Google Docs', 'Choose in Google Drive']) {
    const prompt = {
      title: 'Open Google Doc',
      message: 'Open this document.',
      label,
      url: 'https://docs.google.com/document/d/abc/edit?tab=t.0',
      proceed() {},
    };
    const html = renderToStaticMarkup(
      createElement(DocumentLinkDialog, {
        prompt,
        close() {},
      })
    );
    assert.match(html, /<dialog\b[^>]*><form\b/);
    assert.match(html, /<button type="button"[^>]*>Cancel<\/button>/);
    assert.equal(
      html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1],
      label
    );
    assert.ok(html.includes('href="' + prompt.url + '"'));
  }
});

test('private GitHub access explains scope and local retention before sign-in', async () => {
  const {
    module: { GitHubConnect },
  } = await runnerImport<typeof import('../src/workspace/GitHubDialog.tsx')>(
    './src/workspace/GitHubDialog.tsx',
    { configFile: false }
  );
  const url = 'https://github.com/acme/notes/blob/main/todo.md';
  const html = renderToStaticMarkup(
    createElement(GitHubConnect, {
      url,
      access: 'private',
      integration: createIntegrations().github,
      opening: 'This file may be private.',
      onConnected() {},
      close() {},
    })
  );
  assert.match(html, /<dialog\b[^>]*><form\b/);
  assert.match(html, /public and private repositories/);
  assert.match(html, /acme\/notes/);
  assert.match(html, /local copy/);
  assert.match(html, /<button type="button"[^>]*>Cancel<\/button>/);
  assert.match(
    html,
    /<button type="submit"[^>]*>.*Sign in with GitHub<\/button>/s
  );
  assert.doesNotMatch(html, /Commit changes/);
});

test('JSX source has a primary insert or apply command and escapes raw tags', async () => {
  const {
    module: { MdxSource },
  } = await runnerImport<typeof import('../src/editor/MdxSource.tsx')>(
    './src/editor/MdxSource.tsx',
    { configFile: false }
  );
  const { EditorState } = await import('prosemirror-state');
  const { parseMarkdown } = await import('../src/editor/markdown.ts');
  const doc = parseMarkdown('<Note>Draft</Note>', 'mdx')!;
  const state = EditorState.create({ doc });
  for (const target of [undefined, { pos: 0, node: doc.child(0) }]) {
    const html = renderToStaticMarkup(
      createElement(MdxSource, {
        request: { state, target },
        view: {} as import('prosemirror-view').EditorView,
        close() {},
      })
    );
    assert.match(html, /<dialog\b[^>]*><form\b/);
    assert.match(html, /<textarea[^>]*>&lt;Note&gt;/);
    assert.equal(
      html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1],
      target ? 'Apply changes' : 'Insert JSX'
    );
  }
});

import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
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

// The label a button shows, without the hidden labels that reserve its width.
function visibleText(html = '') {
  return html
    .split(/<span aria-hidden="true">.*?<\/span>/)
    .join('')
    .split(/<[^>]*>/)
    .join('');
}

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
    // The visible dismissal comes just before the command, with no close icon.
    assert.match(
      html,
      />(?:Cancel|Close)<\/button><button type="submit"/,
      mode
    );
    assert.doesNotMatch(html, /aria-label="Close"/, mode);
    // An action that is hard to undo is announced as an alert and starts on Cancel.
    assert.equal(html.includes('role="alertdialog"'), mode === 'delete', mode);
    assert.equal(html.includes('data-destructive'), mode === 'delete', mode);
  }
});

test('the shared frame guards unsaved input and work in progress', async () => {
  const {
    module: { Modal },
  } = await runnerImport<typeof import('../src/editor/Surfaces.tsx')>(
    './src/editor/Surfaces.tsx',
    { configFile: false }
  );
  const props = {
    title: 'Edit',
    command: 'Apply',
    onClose() {},
    onSubmit() {},
  };
  const html = (overrides = {}) =>
    renderToStaticMarkup(createElement(Modal, { ...props, ...overrides }));
  assert.match(html(), /closedby="any"/);
  assert.match(html({ dirty: true }), /closedby="none"/);
  const busy = html({ busy: true });
  assert.match(busy, /closedby="none"/);
  assert.equal(busy.match(/<button[^>]*disabled/g)?.length, 2);
  // An error follows the content it explains, so only the buttons move for it.
  assert.match(
    html({ error: 'Failed', children: 'Body' }),
    />Body<\/div><p [^>]*role="alert">Failed<\/p><div class="dialog-actions">/
  );
});

test('only the shared frame defines dialog markup and styles', () => {
  for (const file of globSync('src/**/*.{tsx,css}')) {
    const path = file.replaceAll('\\', '/');
    if (/^src\/editor\/(?:Surfaces\.tsx|surfaces\.css)$/.test(path)) continue;
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(
      source,
      path.endsWith('.css')
        ? /(?:^|[\s,}])dialog(?=[\s:[.{,])[^;]*\{|\.dialog-(?:frame|body|actions|error)\b/m
        : /<dialog\b|\bdialog-(?:frame|body|actions|error)\b/,
      path + ' Use Modal from editor/Surfaces.tsx'
    );
  }
});

test('long lists of choices can be searched', async () => {
  const {
    module: { ChoiceList, searchChoices },
  } = await runnerImport<typeof import('../src/editor/Surfaces.tsx')>(
    './src/editor/Surfaces.tsx',
    { configFile: false }
  );
  const options = [
    { value: 'a', label: 'Old Work' },
    { value: 'b', label: 'Work' },
    { value: 'c', label: 'Été', context: 'Work' },
    { value: 'd', label: 'Winter', context: 'Travel / Routes' },
  ];
  const find = (query: string) =>
    searchChoices(options, query).map(({ value }) => value);
  assert.deepEqual(find(' '), ['a', 'b', 'c', 'd']);
  assert.deepEqual(find('work'), ['b', 'a']);
  assert.deepEqual(find('ete'), ['c']);
  assert.deepEqual(find('travel win'), ['d']);
  assert.deepEqual(find('travel'), []);
  const html = (count: number) =>
    renderToStaticMarkup(
      createElement(ChoiceList, {
        label: 'Folder',
        value: '0',
        options: Array.from({ length: count }, (_, i) => ({
          value: String(i),
          label: 'Folder ' + i,
        })),
        onChange() {},
      })
    );
  assert.doesNotMatch(html(10), /searchbox/);
  assert.match(html(11), /role="searchbox"/);
});

test('dialogs list their choices instead of opening another pop-up', () => {
  for (const file of globSync('src/**/*.tsx')) {
    const source = readFileSync(file, 'utf8');
    for (const [dialog] of source.matchAll(/<Modal\b[\s\S]*?<\/Modal>/g))
      assert.doesNotMatch(
        dialog,
        /<(?:Picker|Dropdown|ContextMenu|select)\b/,
        file + ' Use ChoiceList from editor/Surfaces.tsx'
      );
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
    // Sorting by path puts this between a folder and its contents.
    { path: 'Notes 2', files: [] },
    { path: 'Notes/Ideas', files: [] },
    { path: 'Other', files: [] },
  ];
  for (const [action, command] of [
    [{ mode: 'new', path: '' }, 'Create'],
    [{ mode: 'new', path: 'Notes/Ideas' }, 'Create'],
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
    // A folder made inside another names where it will go.
    if (action.mode === 'new')
      assert.match(
        html,
        action.path ? />New folder in “Ideas”<\/h2>/ : />New folder<\/h2>/
      );
    if (action.mode === 'move') {
      assert.match(html, /aria-label="Destination folder"/);
      assert.match(html, /<h2[^>]*>Move “[^<]+” to<\/h2>/);
      const rows = [...html.matchAll(/<label[^>]*>.*?<\/label>/g)].map(
        ([row]) => row
      );
      assert.deepEqual(
        rows.map((row) => row.match(/<span>(.*?)<\/span>/)?.[1]),
        'file' in action
          ? ['Documents', 'Notes', 'Ideas', 'Notes 2', 'Other']
          : ['Documents', 'Notes 2', 'Other']
      );
      // It starts on the current folder, where moving would do nothing.
      const checked = rows.filter((row) => row.includes('checked=""'));
      assert.equal(checked.length, 1);
      assert.match(checked[0]!, />Current</);
      assert.match(html, /<button type="submit"[^>]*disabled=""/);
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
      pending: 'Connecting…',
      view: 'View in Google Docs',
      error: 'It failed.',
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
    const command = html.match(
      /<button type="submit"[^>]*>(.*?)<\/button>/
    )?.[1];
    assert.equal(visibleText(command), label);
    assert.equal(
      /<\/svg>Choose in Google Drive/.test(command!),
      label.includes('Drive')
    );
    // A failure is an error beside the instructions, not a replacement.
    assert.match(html, /Open this document\..*role="alert">It failed\./);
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
  assert.match(html, /<h2[^>]*>Connect GitHub to open this file</);
  assert.match(html, /class="external-link"[^>]*>View on GitHub</);
  assert.match(html, /public and private repositories/);
  assert.match(html, /acme\/notes/);
  assert.match(html, /local copy/);
  assert.match(html, /<button type="button"[^>]*>Cancel<\/button>/);
  assert.match(
    html,
    /<button type="submit"[^>]*><span class="stable-label"><span>.*?Sign in with GitHub<\/span>/s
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
    const command = html.match(
      /<button type="submit"[^>]*>(.*?)<\/button>/
    )?.[1];
    assert.equal(visibleText(command), target ? 'Apply changes' : 'Insert JSX');
    assert.match(
      html,
      target ? /<h2[^>]*>Edit “Note” source</ : /<h2[^>]*>Insert JSX</
    );
    // An unchanged source has nothing to apply. The sample can be inserted.
    assert.equal(/<button type="submit"[^>]* disabled=""/.test(html), !!target);
    // The button already fits the labels it can change to.
    assert.match(command!, /aria-hidden="true">Apply changes</);
  }
});

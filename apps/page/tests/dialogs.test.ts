import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import app from '../package.json' with { type: 'json' };
import { graderMetadata } from '../scripts/graderMetadata.ts';
import { makeDocument } from '../src/library/documents.ts';
import { createGoogleIntegration } from '../src/library/googleIntegration.ts';
import type { GoogleAction } from '../src/workspace/useGoogleDocs.ts';
import type { Mode } from '../src/workspace/Dialog.tsx';
import type { GitHubReview } from '../src/library/githubReview.ts';
import { useConnectionSetup } from '../src/workspace/useConnectionSetup.ts';

test('failed dialog imports offer a retry and disable duplicate requests while loading', async () => {
  const {
    module: { DialogLoadError },
  } = await runnerImport<typeof import('../src/workspace/loadView.tsx')>(
    './src/workspace/loadView.tsx',
    { configFile: false }
  );
  function render(loading: boolean) {
    return renderToStaticMarkup(
      createElement(DialogLoadError, { loading, close() {}, retry() {} })
    );
  }
  const failed = render(false);
  assert.match(failed, />This dialog didn’t load<\/h2>/);
  assert.match(failed, /<button type="button"[^>]*>Cancel<\/button>/);
  assert.match(failed, /<button type="submit"[^>]*>.*Try again/);
  assert.doesNotMatch(failed, /<button type="submit"[^>]* disabled/);
  const loading = render(true);
  assert.match(loading, /<button type="submit"[^>]* disabled/);
  assert.match(loading, /loading-shimmer">Loading<\/span>/);
});

test('the installer guide explains the selected file and leaves Done as the default', async () => {
  const {
    module: { InstallGuide },
  } = await runnerImport<typeof import('../src/workspace/DownloadPage.tsx')>(
    './src/workspace/DownloadPage.tsx',
    { configFile: false }
  );
  for (const [target, instruction] of [
    ['macos', /\.dmg file and drag the GT Page icon into Applications/],
    ['windows', /\.exe file, choose Install, then Finish/],
    ['linux-x64', /AppImage.*allow it to run as a program/],
    ['linux-arm64-deb', /\.deb file in your software installer/],
  ] as const) {
    const html = renderToStaticMarkup(
      createElement(InstallGuide, { target, close() {} })
    );
    assert.match(html, instruction);
    assert.match(html, /<img [^>]*src="\/celsus.png" alt=""/);
    assert.match(html, /href="\/downloads" target="_blank"/);
    assert.match(html, /<button type="submit"[^>]*>Done<\/button>/);
    assert.equal(html.match(/<button/g)?.length, 1);
    const fromList = renderToStaticMarkup(
      createElement(InstallGuide, { target, fromList: true, close() {} })
    );
    assert.match(fromList, instruction);
    assert.doesNotMatch(fromList, /href="\/downloads"/);
  }
});

test('AppImage setup shows the current file and lets the user skip the shortcut', async () => {
  const {
    module: { AppImageDialog },
  } = await runnerImport<typeof import('../src/workspace/AppImageDialog.tsx')>(
    './src/workspace/AppImageDialog.tsx',
    { configFile: false }
  );
  const html = renderToStaticMarkup(
    createElement(AppImageDialog, {
      setup: { offer: async () => undefined, add: async () => true, skip() {} },
      path: '/home/author/<Apps> & Tools/GT Page.AppImage',
      close() {},
    })
  );
  assert.match(html, /<img [^>]*src="\/celsus.png" alt=""/);
  assert.match(
    html,
    /<bdi [^>]*dir="ltr">\/home\/author\/&lt;Apps&gt; &amp; Tools\/<wbr\/>GT Page.AppImage<\/bdi>/
  );
  assert.match(html, /<button type="button"[^>]*>Skip<\/button>/);
  assert.match(html, /<button type="submit"[^>]*>.*Add shortcut/);
});

test('GitHub requires a reviewed change and escapes the source and destination', async () => {
  const {
    module: { CommitForm },
  } = await runnerImport<typeof import('../src/workspace/GitHubCommit.tsx')>(
    './src/workspace/GitHubCommit.tsx',
    { configFile: false }
  );
  const target = {
    repo: 'owner/project',
    path: 'docs/<page>.mdx',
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
  };
  function form(data: GitHubReview | undefined, overrides = {}) {
    return renderToStaticMarkup(
      createElement(CommitForm, {
        login: 'writer',
        busy: false,
        error: '',
        close() {},
        submit() {},
        ...overrides,
        review: data,
      })
    );
  }
  function command(html: string) {
    return visibleText(
      html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1]
    );
  }
  const html = form(review);
  assert.match(html, /<dialog\b[^>]*role="alertdialog"[^>]*><form\b/);
  assert.match(html, /@writer/);
  assert.match(html, /owner\/project/);
  assert.match(html, /docs\/update/);
  assert.match(html, /docs\/&lt;page&gt;.mdx/);
  assert.match(html, /&lt;Note \/&gt;/);
  assert.match(html, /value="Update &lt;page&gt;.mdx"/);
  assert.equal(command(html), 'Commit changes');
  assert.doesNotMatch(html, /type="submit"[^>]*disabled/);
  assert.doesNotMatch(html, /loading-shimmer/);
  const busy = form(review, { busy: true });
  assert.match(busy, /type="submit"[^>]*disabled/);
  assert.match(busy, /<span class="loading-shimmer">Committing<\/span>/);
  const legacy = form({ ...review, unverified: true });
  assert.match(legacy, /type="checkbox" required/);
  assert.match(legacy, /type="submit"[^>]*disabled/);
  assert.equal(command(form({ kind: 'current', target })), 'Done');
  assert.equal(
    command(form({ kind: 'conflict', target })),
    'Open latest version'
  );
  assert.equal(command(form(review, { error: 'Review again' })), 'Check again');
  assert.equal(
    command(form(undefined, { error: 'Retry read' })),
    'Check again'
  );
});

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

function assertDisconnect(html: string, name: string, busy = false) {
  // It opens the action row, apart from the everyday rows and the command.
  const button = html.match(
    /<div class="dialog-actions">(<button\b[^>]*>[^<]*<\/button>)/
  )?.[1];
  assert.ok(button, name + ' belongs at the start of the action row');
  assert.equal(visibleText(button), 'Disconnect');
  assert.ok(button.includes(`aria-label="${name}"`));
  assert.match(button, /type="button" class="danger"/);
  assert.doesNotMatch(button, /autofocus/i);
  assert.equal(button.includes('disabled'), busy);
  assert.equal(html.match(/>Disconnect</g)?.length, 1);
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

test('Google Docs Settings groups Drive actions and opens the picker on Enter', async () => {
  const {
    module: { GoogleSettings },
  } = await runnerImport<
    typeof import('../src/workspace/GoogleConnection.tsx')
  >('./src/workspace/GoogleConnection.tsx', { configFile: false });
  const google = {
    connected: true,
    busy: false,
    open() {},
    create() {},
    recent() {},
    disconnect() {},
    closeAction() {},
  };
  const html = renderToStaticMarkup(createElement(GoogleSettings, { google }));
  assert.match(html, />Google Docs Settings<\/h2>/);
  const actions = html.matchAll(
    /<button type="(?:submit|button)" class="connection-action".*?<\/button>/gs
  );
  assert.deepEqual(
    Array.from(actions, ([button]) => visibleText(button)),
    ['Open Google Doc', 'New Google Doc', 'Recent Google Docs']
  );
  assertDisconnect(html, 'Disconnect Google Docs');
  // Enter runs the first action. Done is the only other way out.
  assert.equal(html.match(/type="submit"/g)?.length, 1);
  assert.match(html, /type="submit" class="connection-action"/);
  assert.match(html, /data-dismiss="">Done<\/button><\/div>/);
  const expired = renderToStaticMarkup(
    createElement(GoogleSettings, {
      google: { ...google, connected: false },
      error: 'Session expired',
    })
  );
  assert.match(expired, /role="alert">Session expired<\/p>/);
  assert.match(expired, /type="submit"[^>]*>Reconnect Google<\/button>/);
  assert.doesNotMatch(expired, /Disconnect Google Docs/);
});

test('Google document dialogs use a named field or a searchable Drive list with an explicit choice', async () => {
  const {
    module: { GoogleDocumentDialog },
  } = await runnerImport<
    typeof import('../src/workspace/GoogleConnection.tsx')
  >('./src/workspace/GoogleConnection.tsx', { configFile: false });
  const google = {
    ...createGoogleIntegration(),
    opened() {},
    closeAction() {},
  };
  const render = (action: Exclude<GoogleAction, { kind: 'settings' }>) =>
    renderToStaticMarkup(
      createElement(GoogleDocumentDialog, { action, google })
    );
  const create = render({ kind: 'new' });
  assert.match(create, />New Google Doc<\/h2>/);
  assert.match(create, /aria-label="Document name"/);
  assert.match(create, /<button type="submit"[^>]*disabled=""/);
  assert.match(visibleText(create), /CancelCreate$/);
  const rename = render({ kind: 'rename', id: '123', title: '<Old title>' });
  assert.match(rename, /value="&lt;Old title&gt;"/);
  assert.match(rename, /<button type="submit"[^>]*disabled=""/);
  assert.match(visibleText(rename), /CancelRename$/);
  const empty = render({ kind: 'recent', files: [] });
  assert.match(visibleText(empty), /No recent documents.*Close$/);
  assert.doesNotMatch(empty, /data-dismiss/);
  const recent = render({
    kind: 'recent',
    files: Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      title: 'Document ' + i,
    })),
  });
  assert.match(recent, /role="searchbox"/);
  assert.equal(recent.match(/type="radio"/g)?.length, 20);
  assert.match(recent, /<button type="submit"[^>]*disabled=""/);
  assert.match(visibleText(recent), /CancelOpen$/);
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
      pending: 'Connecting',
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

test('Pangram separates one billable check from automatic document checks', async () => {
  const {
    module: { PangramDialog },
  } = await runnerImport<
    typeof import('../src/workspace/PangramConnection.tsx')
  >('./src/workspace/PangramConnection.tsx', { configFile: false });
  const render = (overrides = {}) =>
    renderToStaticMarkup(
      createElement(PangramDialog, {
        account: {
          connected: true,
          enabled: false,
          pending: false,
          busy: false,
          scanning: false,
          problem: '',
          error: '',
          unavailable: '',
          async update() {
            return true;
          },
          stop() {},
          clearError() {},
          setup: { open: false, on: true, choose() {}, leave() {} },
          connect() {},
          end() {},
          ...overrides,
        },
        close() {},
      })
    );
  const failed = render({ error: 'Check failed' });
  assert.match(failed, /role="alert">Check failed/);
  assert.match(
    render({ problem: 'Out of credits' }),
    /role="alert">Out of credits/
  );
  const check = render();
  assert.match(check, />Pangram Settings<\/h2>/);
  assert.doesNotMatch(check, /Check text/);
  assert.match(visibleText(check), /Check documents automatically/);
  assert.match(
    visibleText(check),
    /each document you open.*Each check uses your API credits/
  );
  assert.doesNotMatch(check, /role="switch"[^>]* checked/);
  assert.match(render({ enabled: true }), /role="switch"[^>]* checked/);
  assert.match(check, /class="outline-button" disabled="">Cancel check</);
  assertDisconnect(check, 'Disconnect Pangram');
  assertDisconnect(render({ busy: true }), 'Disconnect Pangram', true);
  assert.match(visibleText(check), /DisconnectCancelSave changes$/);
  assert.match(check, /type="submit"[^>]*disabled/);
  const active = render({ scanning: true });
  assert.match(active, /class="outline-button">Cancel check</);
  const blocked = render({ unavailable: 'Copying disabled' });
  assert.match(blocked, /role="alert">Copying disabled.*Disconnect Pangram/);
});

test('setup waits for successful authorization and skips restored accounts', async () => {
  const {
    module: { ConnectionSetups },
  } = await runnerImport<typeof import('../src/workspace/ConnectionSetup.tsx')>(
    './src/workspace/ConnectionSetup.tsx',
    { configFile: false }
  );
  const pending = { connected: false, pending: true };
  const approved = { connected: true, pending: false };
  const denied = { connected: false, pending: false };
  function render(...steps: (typeof pending | 'cancel' | 'off' | 'done')[]) {
    let enabled = 0;
    function Flow() {
      const [index, advance] = useState(0);
      const { controls, track, drop } = useConnectionSetup(() => enabled++);
      const step = steps[index];
      if (step) {
        if (step === 'cancel') drop();
        else if (step === 'off') controls.choose(false);
        else if (step === 'done') controls.leave();
        else track(step, false);
        advance(index + 1);
      }
      return createElement(ConnectionSetups, {
        pangram: {
          ...approved,
          enabled: false,
          busy: false,
          scanning: false,
          problem: '',
          error: '',
          unavailable: '',
          update: async () => true,
          stop() {},
          clearError() {},
          setup: controls,
          connect() {},
          end() {},
        },
      });
    }
    const html = renderToStaticMarkup(createElement(Flow));
    return { html, enabled };
  }
  const idle = { html: '', enabled: 0 };
  assert.deepEqual(render(approved), idle);
  assert.deepEqual(render(pending, pending), idle);
  assert.deepEqual(render(pending, denied), idle);
  assert.deepEqual(render(pending, 'cancel', approved), idle);
  const { html: connected, enabled } = render(pending, approved);
  assert.equal(enabled, 0);
  assert.match(connected, />Connect Pangram<\/h2>.*Connected/);
  assert.match(connected, /role="switch"[^>]* checked=""/);
  assert.match(visibleText(connected), /each document you open/);
  assert.match(visibleText(connected), /Starts when you close this window/);
  assertDisconnect(connected, 'Disconnect Pangram');
  assert.match(visibleText(connected), /Disconnect.*Done$/);
  const { html: off } = render(pending, approved, 'off');
  assert.doesNotMatch(off, /role="switch"[^>]* checked=""/);
  assert.match(visibleText(off), /Nothing is sent.*Done$/);
  assert.deepEqual(render(pending, approved, 'off', 'done'), idle);
  assert.deepEqual(render(pending, approved, 'done', approved), {
    html: '',
    enabled: 1,
  });
});

test('ChatGPT settings separate the account default from an explicit model and allow disconnect when offline', async () => {
  const {
    module: { ChatGPTSettings },
  } = await runnerImport<
    typeof import('../src/workspace/ChatGPTConnection.tsx')
  >('./src/workspace/ChatGPTConnection.tsx', { configFile: false });
  const catalog = {
    defaultModel: 'gpt-current',
    models: [
      { id: 'gpt-other', name: 'Another model' },
      { id: 'gpt-current', name: 'Account model', default: true },
    ],
  };
  function render(model: string, { offline = false, busy = false } = {}) {
    return renderToStaticMarkup(
      createElement(ChatGPTSettings, {
        status: {
          connected: true,
          pending: false,
          enabled: true,
          model,
          email: '<account>',
        },
        catalog: offline ? undefined : catalog,
        busy,
        error: offline ? 'No connection' : '',
        close() {},
        reload() {},
        run() {},
      })
    );
  }
  const settings = render('');
  assertDisconnect(settings, 'Disconnect ChatGPT');
  assertDisconnect(render('', { busy: true }), 'Disconnect ChatGPT', true);
  assert.match(settings, /ChatGPT Settings<\/h2><p>&lt;account&gt;<\/p>/);
  assert.match(
    visibleText(settings),
    /flagged text and its context to OpenAI.*long drafts.*Suggest fix/
  );
  assert.match(settings, /role="switch"[^>]* checked=""/);
  assert.match(settings, /type="submit"[^>]*disabled/);
  assert.match(settings, /Account default · Account model/);
  assert.match(settings, /type="radio"[^>]*checked="" value=""/);
  assert.match(
    render('gpt-other'),
    /type="radio"[^>]*checked="" value="gpt-other"/
  );
  assert.equal(settings.match(/Account model/g)?.length, 1);
  assert.doesNotMatch(settings, /Automatic ·/);
  const pinned = render('gpt-current');
  assert.match(pinned, /Saved model · Account model/);
  assert.match(pinned, /type="submit"[^>]*disabled/);
  assert.doesNotMatch(pinned, /value="gpt-current"/);
  assert.match(render('missing'), /Saved model unavailable · missing/);
  const offline = render('', { offline: true });
  assertDisconnect(offline, 'Disconnect ChatGPT');
  assert.match(
    offline,
    /Reload models.*role="alert">No connection.*Disconnect ChatGPT/
  );
  assert.doesNotMatch(offline, /type="radio"/);
});

test('the writing picker selects Sol automatically and offers one current release per cost tier', async () => {
  const {
    module: { ChatGPTSettings },
  } = await runnerImport<
    typeof import('../src/workspace/ChatGPTConnection.tsx')
  >('./src/workspace/ChatGPTConnection.tsx', { configFile: false });
  const names = [
    'GPT-6.3-Astra',
    'GPT-6.2-Astra',
    'GPT-6.2-Sol',
    'GPT-6.1 Terra',
    'GPT-6.1-Sol',
    'GPT-6-Astra',
    'GPT-6-Sol',
    'GPT-6-Luna',
    'GPT-5.6-Sol',
    'GPT-5.6-Terra',
    'GPT-5.6-Luna',
  ];
  const catalog = {
    defaultModel: 'gpt-6.2-sol',
    models: names.map((name) => ({
      name,
      id: name.toLowerCase().replace(' ', '-'),
    })),
  };
  function render(model: string) {
    return renderToStaticMarkup(
      createElement(ChatGPTSettings, {
        status: { connected: true, pending: false, enabled: true, model },
        catalog,
        busy: false,
        error: '',
        close() {},
        reload() {},
        run() {},
      })
    );
  }
  const automatic = render('');
  assert.equal(automatic.match(/type="radio"/g)?.length, 4);
  assert.equal(automatic.match(/GPT-6\.3-Astra/g)?.length, 1);
  assert.match(automatic, /Automatic · GPT-6\.2-Sol/);
  assert.match(automatic, /type="radio"[^>]*checked="" value=""/);
  assert.equal(automatic.match(/GPT-6\.2-Sol/g)?.length, 1);
  assert.doesNotMatch(
    automatic,
    /Account default|searchbox|GPT-6\.2-Astra|GPT-6\.1-Sol|GPT-5/
  );
  assert.match(
    automatic,
    /GPT-6\.2-Sol.*GPT-6\.3-Astra.*GPT-6\.1 Terra.*GPT-6-Luna/
  );
  assert.match(automatic, /Medium cost.*High cost.*Low cost.*Lowest cost/);
  assert.match(
    render('gpt-6-luna'),
    /type="radio"[^>]*checked="" value="gpt-6-luna"/
  );
  const old = render('gpt-6.1-sol');
  assert.match(old, /Saved model · GPT-6\.1-Sol/);
  assert.doesNotMatch(old, /value="gpt-6.1-sol"|unavailable/);
  assert.match(old, /type="submit"[^>]*disabled/);
});

test('GitHub Settings keeps account actions available with or without a selected repository', async () => {
  const {
    module: { GitHubAccountSettings },
  } = await runnerImport<typeof import('../src/workspace/GitHubSettings.tsx')>(
    './src/workspace/GitHubSettings.tsx',
    { configFile: false }
  );
  const render = (
    current?: import('../src/library/githubWorkspace.ts').GitHubWorkspace
  ) =>
    renderToStaticMarkup(
      createElement(GitHubAccountSettings, {
        login: 'writer',
        current,
        open() {},
        go() {},
        close() {},
        disconnect() {},
      })
    );
  const signedIn = render();
  assertDisconnect(signedIn, 'Disconnect GitHub');
  assert.match(signedIn, />GitHub Settings<\/h2>/);
  assert.match(
    visibleText(signedIn),
    /@writer.*Open from GitHub.*Import repository.*DisconnectDone$/
  );
  assert.doesNotMatch(
    signedIn,
    /Repository settings|New GitHub file|Review and push/
  );
  const current = {
    login: 'writer',
    source: { name: 'writer/notes', private: true, branch: 'main' },
    repo: 'writer/notes',
    branch: 'draft',
    interval: 0 as const,
  };
  const repository = render(current);
  assertDisconnect(repository, 'Disconnect GitHub');
  assert.match(
    visibleText(repository),
    /New GitHub file.*Review and push.*Repository settingswriter\/notesdraftManual push only/
  );
  assert.match(
    visibleText(render({ ...current, project: true })),
    /@writerOpen workspace/
  );
});

test('Repository settings isolate automatic writing branches from manual pull requests', async () => {
  const {
    module: { GitHubSettings, BranchList },
  } = await runnerImport<typeof import('../src/workspace/GitHubSettings.tsx')>(
    './src/workspace/GitHubSettings.tsx',
    { configFile: false }
  );
  const source = { name: 'writer/notes', branch: 'main', private: true };
  const props = {
    login: 'writer',
    source,
    close() {},
    save() {},
    changeRepo() {},
  };
  const render = (
    current?: import('../src/library/githubWorkspace.ts').GitHubWorkspace
  ) =>
    renderToStaticMarkup(createElement(GitHubSettings, { ...props, current }));
  const first = render();
  assert.match(first, /<dialog\b[^>]*><form\b/);
  assert.match(first, /writer\/gt-page\/[a-z0-9-]+/);
  assert.match(first, /first push creates this branch from main/);
  assert.match(first, /checked="" value="new"/);
  assert.match(first, /checked="" value="5"/);
  assert.match(first, /Every minute/);
  assert.match(first, /Every 15 minutes/);
  assert.doesNotMatch(first, /type="submit"[^>]*disabled/);
  const publicRepo = renderToStaticMarkup(
    createElement(GitHubSettings, {
      ...props,
      source: { ...source, private: false },
    })
  );
  assert.match(publicRepo, /This repository is public/);

  const workspace = {
    login: 'writer',
    source,
    repo: source.name,
    branch: 'writer/gt-page/stable',
    interval: 0 as const,
  };
  const pending = render({ ...workspace, base: 'main' });
  assert.match(pending, /writer\/gt-page\/stable/);
  assert.match(pending, /checked="" value="0"/);
  assert.match(pending, /type="submit"[^>]*disabled/);
  const existing = render({ ...workspace, branch: 'docs/<edit>' });
  assert.match(existing, /checked="" value="existing"/);
  assert.match(existing, /value="docs\/&lt;edit&gt;"/);
  assert.match(existing, /Browse branches/);
  assert.match(existing, /type="submit"[^>]*disabled/);

  const pull = render({
    ...workspace,
    pull: { repo: source.name, number: 67, title: 'Fix the manual' },
  });
  assert.match(pull, /checked="" value="pull"/);
  assert.match(pull, /Current pull request #67 · Fix the manual/);
  assert.match(pull, /value="67"/);
  assert.match(pull, /manual push/);
  assert.doesNotMatch(pull, /Every minute|Every 5 minutes/);
  assert.match(pull, /type="submit"[^>]*disabled/);

  const branches = renderToStaticMarkup(
    createElement(BranchList, {
      source,
      first: {
        branches: [
          'main',
          ...Array.from({ length: 199 }, (_, i) => 'chapter/' + i),
        ],
        more: true,
      },
      branch: 'chapter/3',
      close() {},
      select() {},
    })
  );
  assert.match(branches, /role="searchbox"/);
  assert.equal(branches.match(/type="radio"/g)?.length, 200);
  assert.match(branches, /checked="" value="chapter\/3"/);
  assert.match(branches, /More branches/);
  assert.match(branches, /type="submit"[^>]*disabled/);
});

test('GitHub file and target dialogs name the branch, keep blanks disabled and explain local recovery', async () => {
  const {
    module: { NewGitHubFile, GitHubRefresh },
  } = await runnerImport<typeof import('../src/workspace/GitHubFiles.tsx')>(
    './src/workspace/GitHubFiles.tsx',
    { configFile: false }
  );
  const {
    module: { GitHubLookup, GitHubResume },
  } = await runnerImport<typeof import('../src/workspace/GitHubTarget.tsx')>(
    './src/workspace/GitHubTarget.tsx',
    { configFile: false }
  );
  const login = 'writer';
  const source = { name: 'example/novel', branch: 'main', private: true };
  const target = {
    login,
    source,
    repo: source.name,
    branch: 'writer/gt-page/test',
    base: 'main',
    path: 'book/intro.md',
  };
  const workspace = { ...target, interval: 5 as const };
  const props = { workspace, close() {} };
  const create = renderToStaticMarkup(
    createElement(NewGitHubFile, { ...props, docs: [], add() {} })
  );
  assert.match(create, /writer\/gt-page\/test/);
  assert.match(create, /Every 5 minutes/);
  assert.match(create, /type="submit"[^>]*disabled/);
  const refresh = renderToStaticMarkup(
    createElement(GitHubRefresh, {
      ...props,
      path: target.path,
      async replace() {},
    })
  );
  assert.match(refresh, /Keep copy and refresh/);
  assert.match(refresh, /book\/intro.md/);
  const lookup = renderToStaticMarkup(
    createElement(GitHubLookup, { login, close() {}, choose() {}, save() {} })
  );
  assert.match(lookup, /type="submit"[^>]*disabled/);
  assert.match(lookup, /manual pushes/);
  const resume = renderToStaticMarkup(
    createElement(GitHubResume, { login, target, close() {}, save() {} })
  );
  assert.match(resume, /Pushes will be manual/);
  assert.match(resume, /writer\/gt-page\/test/);
});

test('a repository pull request reviews every change, defaults to draft and warns before publishing', async () => {
  const {
    module: { GitHubPull },
  } = await runnerImport<typeof import('../src/workspace/GitHubPull.tsx')>(
    './src/workspace/GitHubPull.tsx',
    { configFile: false }
  );
  const source = { name: 'example/manual', branch: 'main', private: false };
  const edits = [
    { id: 'a', path: 'intro.md', original: 'Before', text: 'After' },
    { id: 'b', path: 'api/<note>.mdx', text: '<Note />' },
  ];
  function review(changes: typeof edits, base?: string) {
    const html = renderToStaticMarkup(
      createElement(GitHubPull, {
        workspace: {
          source,
          login: 'writer',
          repo: source.name,
          branch: 'writer/gt-page/test',
          base,
          interval: 0,
          project: true,
        },
        changes,
        submit: () => assert.fail('Opening the review cannot push'),
        created: () => assert.fail('Opening the review cannot create a PR'),
        close() {},
      })
    );
    const command = visibleText(
      html.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1]
    );
    return { html, command };
  }
  const first = review(edits, source.branch);
  assert.equal(first.command, 'Push and create');
  assert.match(first.html, /role="alertdialog"[^>]*data-destructive/);
  assert.match(first.html, /example\/manual/);
  assert.match(first.html, /From writer\/gt-page\/test/);
  assert.match(first.html, /Into main/);
  assert.match(first.html, /@writer/);
  assert.match(first.html, /will be public/);
  assert.match(first.html, /CI checks even for drafts/);
  assert.match(first.html, /2 files in this commit/);
  assert.match(first.html, /intro\.md/);
  assert.match(first.html, /data-line="removed">− Before/);
  assert.match(first.html, /api\/&lt;note&gt;\.mdx/);
  assert.match(first.html, /data-line="added">\+ &lt;Note \/&gt;/);
  assert.match(first.html, /Pull request title<input[^>]+required/);
  assert.match(first.html, /value="Update 2 files with GT Page"/);
  assert.match(first.html, /Description \(optional\)<textarea/);
  assert.match(first.html, /type="checkbox" checked=""\/>Create as draft/);
  assert.doesNotMatch(first.html, /earlier commits/);
  const committed = review([]);
  assert.equal(committed.command, 'Create pull request');
  assert.match(committed.html, /earlier commits on this branch/);
  assert.match(
    committed.html,
    /manual\/compare\/main\.\.\.writer%2Fgt-page%2Ftest/
  );
  assert.doesNotMatch(committed.html, /type="submit"[^>]*disabled/);
  const empty = review([], source.branch);
  assert.equal(empty.command, 'Done');
  assert.match(empty.html, /Edit a file before creating a pull request/);
  assert.doesNotMatch(empty.html, /data-destructive|<input/);
});

test('Settings shows both versions and links to the legal pages', async () => {
  const {
    module: { SettingsDialog },
  } = await runnerImport<typeof import('../src/workspace/SettingsDialog.tsx')>(
    './src/workspace/SettingsDialog.tsx',
    {
      configFile: false,
      // The app and grader can release independently.
      define: { 'import.meta.env.GT_GRADER_VERSION': JSON.stringify('2.4.6') },
    }
  );
  const html = renderToStaticMarkup(
    createElement(SettingsDialog, { close() {} })
  );
  assert.ok(html.includes(`<dt>GT Page version</dt><dd>${app.version}</dd>`));
  assert.ok(html.includes('<dt>gt-grader version</dt><dd>2.4.6</dd>'));
  for (const page of ['terms', 'privacy'])
    assert.match(html, new RegExp(`href="/legal/${page}" target="_blank"`));
  // With nothing to confirm, a close icon replaces the row of buttons.
  assert.match(html, /<button[^>]*data-dismiss=""[^>]*aria-label="Close"/);
  assert.equal(html.match(/<button\b/g)?.length, 1);
  assert.doesNotMatch(html, /dialog-actions/);
});

test('desktop updates keep the user in control of downloading and restarting', async () => {
  const {
    module: { SettingsDialog },
  } = await runnerImport<typeof import('../src/workspace/SettingsDialog.tsx')>(
    './src/workspace/SettingsDialog.tsx',
    { configFile: false, define: graderMetadata }
  );
  const {
    module: { UpdateButton, updateAction },
  } = await runnerImport<typeof import('../src/workspace/UpdateButton.tsx')>(
    './src/workspace/UpdateButton.tsx',
    { configFile: false }
  );
  const current = '1.2.3';
  const version = '1.3.0';
  const calls: string[] = [];
  const commands = {
    check: () => calls.push('check'),
    download: () => calls.push('download'),
    install: () => calls.push('install'),
  };
  function render(
    state: import('../src/workspace/desktopUpdates.ts').UpdateState,
    blocked?: string
  ) {
    const update = updateAction(state, commands, blocked);
    const toolbar = renderToStaticMarkup(
      createElement(UpdateButton, { update, openSettings() {} })
    );
    const dialog = renderToStaticMarkup(
      createElement(SettingsDialog, { update, close() {} })
    );
    const command = visibleText(
      dialog.match(/<button type="submit"[^>]*>(.*?)<\/button>/)?.[1]
    );
    return { toolbar, dialog, command, run: update.run };
  }

  const idle = render({ phase: 'idle', current });
  assert.equal(idle.toolbar, '');
  assert.match(idle.dialog, /GT Page version<\/dt><dd>1\.2\.3<\/dd>/);
  assert.match(idle.dialog, /gt-grader version<\/dt><dd>\d+\.\d+\.\d+/);
  assert.equal(idle.command, 'Check for updates');
  idle.run?.();
  const checking = render({ phase: 'checking', current });
  assert.equal(checking.toolbar, '');
  assert.match(checking.dialog, /loading-shimmer">Checking for updates/);
  assert.equal(checking.run, undefined);
  const latest = render({ phase: 'current', current });
  assert.equal(latest.toolbar, '');
  assert.match(latest.dialog, /<output>Up to date<\/output>/);
  const available = render({ phase: 'available', current, version }, 'Saving');
  assert.match(available.dialog, /<output>GT Page 1\.3\.0<\/output>/);
  assert.equal(available.command, 'Download update');
  assert.match(available.toolbar, /aria-label="Download update"/);
  available.run?.();

  const downloading = render({
    phase: 'downloading',
    current,
    version,
    percent: 34,
  });
  assert.equal(downloading.command, 'Downloading 34%');
  assert.match(downloading.toolbar, /<progress .*value="34"/);
  assert.equal(downloading.run, undefined);
  assert.match(downloading.dialog, /closedby="any"/);
  const blocked = render(
    { phase: 'ready', current, version },
    'Save edits first'
  );
  assert.match(blocked.dialog, /Save edits first.*type="submit"[^>]*disabled/);
  assert.match(blocked.toolbar, /aria-disabled="true".*Save edits first/);
  assert.equal(blocked.run, undefined);
  const ready = render({ phase: 'ready', current, version });
  assert.match(ready.toolbar, /aria-label="Restart to update"/);
  assert.equal(ready.command, 'Restart to update');
  ready.run?.();
  const restarting = render({ phase: 'installing', current, version });
  assert.match(restarting.dialog, /closedby="none"/);
  assert.equal(restarting.run, undefined);
  assert.deepEqual(calls, ['check', 'download', 'install']);

  for (const action of ['check', 'download', 'install'] as const) {
    const failure = render({ phase: 'error', current, action });
    assert.equal(failure.command, 'Retry update');
    assert.match(failure.dialog, /role="alert"/);
    assert.equal(failure.toolbar === '', action === 'check');
    failure.run?.();
  }
  assert.deepEqual(calls.slice(3), ['check', 'check', 'check']);
});

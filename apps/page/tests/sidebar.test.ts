import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { panelWidth, resizedWidth, widthRange } from '../src/editor/sidebar.ts';
import { makeDocument } from '../src/library/documents.ts';
import type { PageDocument } from '../src/library/storage.ts';

test('sidebars enter only after being hidden, never on restore or redraw', async () => {
  const {
    module: { Sidebar, useSidebarEntrance },
  } = await runnerImport<typeof import('../src/editor/Surfaces.tsx')>(
    './src/editor/Surfaces.tsx',
    { configFile: false }
  );

  const library = {
    side: 'left',
    label: 'Library',
    className: 'library',
    children: 'Documents',
  } as const;

  function render(...visibility: boolean[]) {
    function Layout() {
      const [step, setStep] = useState(0);
      const visible = visibility[step]!;
      const enter = useSidebarEntrance(visible);
      if (step + 1 < visibility.length) setStep(step + 1);
      return visible ? createElement(Sidebar, { ...library, enter }) : null;
    }
    return renderToStaticMarkup(createElement(Layout));
  }

  assert.match(render(true), /data-sidebar="left"/);
  assert.doesNotMatch(render(true, true), /data-enter/);
  assert.match(render(false, true), /data-enter/);
  assert.match(render(true, false, true), /data-enter/);
});

test('Settings and Toggle theme have matching fixed-size icons in both themes', async () => {
  const {
    module: { Library },
  } = await runnerImport<typeof import('../src/workspace/WorkspaceShell.tsx')>(
    './src/workspace/WorkspaceShell.tsx',
    { configFile: false }
  );
  for (const theme of ['light', 'dark']) {
    const props = { theme, children: null };
    const html = renderToStaticMarkup(createElement(Library, props));
    const buttons = html.match(/<button\b.*?<\/button>/gs) ?? [];
    for (const label of ['Settings', 'Toggle theme']) {
      const button = buttons.find((item) =>
        item.includes(`aria-label="${label}"`)
      );
      assert.ok(button, label);
      const icon = button.match(/<svg\b[^>]*>/)?.[0];
      assert.ok(icon, label);
      assert.match(icon, /width="16"/);
      assert.match(icon, /height="16"/);
      assert.match(icon, /aria-hidden="true"/);
    }
  }
});

const {
  module: { DocumentList },
} = await runnerImport<typeof import('../src/workspace/DocumentList.tsx')>(
  './src/workspace/DocumentList.tsx',
  { configFile: false }
);

function renderList(docs: PageDocument[]) {
  return renderToStaticMarkup(
    createElement(DocumentList, {
      docs,
      active: docs[0]!.id,
      open() {},
      path: '',
      request() {},
      move() {},
      reorder() {},
    })
  );
}

test('each document has a separate, initially closed menu with Delete', () => {
  const draft = makeDocument();
  const notes = makeDocument('Notes');
  const automatic = makeDocument('', {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Rain' }] }],
  });
  for (const docs of [[draft], [draft, notes, automatic]]) {
    const html = renderList(docs);
    assert.doesNotMatch(html, /<button\b(?:(?!<\/button>).)*<button\b/s);
    assert.equal(html.match(/aria-current="page"/g)?.length, 1);
    for (const doc of docs) {
      const name = doc === automatic ? 'Rain' : doc.title || 'Untitled';
      assert.ok(html.includes('aria-label="More actions for “' + name + '”"'));
      assert.ok(html.includes('<span class="ellipsis">' + name + '</span>'));
    }
    assert.equal(html.match(/aria-expanded="false"/g)?.length, docs.length);
    assert.equal(
      html.match(/inert=""[^>]*><button[^>]*>.*?Delete<\/button>/g)?.length,
      docs.length
    );
  }
});

test('only empty, unnamed local drafts get a trash button, even when inactive', () => {
  const empty = makeDocument('', {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  });
  const trash = /<button\b[^>]*aria-label="Delete empty document"[^>]*>/g;
  const shortcuts = renderList([makeDocument(), empty]).match(trash) ?? [];
  assert.equal(shortcuts.length, 2);
  for (const button of shortcuts) {
    assert.match(button, /type="button"/);
    assert.match(button, /title="Delete empty document"/);
  }

  // All of these can still display “Untitled” in the Library.
  const protectedDocs = renderList([
    makeDocument('Untitled'),
    makeDocument('', {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: '/landscape.svg' } }],
    }),
    makeDocument('', {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Untitled' }] },
      ],
    }),
    { ...makeDocument(), importFormat: 'txt' },
    { ...makeDocument(), markdownUrl: 'https://example.org/note.md' },
    {
      ...makeDocument(),
      githubUrl: 'https://github.com/org/repo/blob/main/a.md',
    },
  ]);
  assert.doesNotMatch(protectedDocs, trash);
});

test('the file tree groups folders first and distinguishes format from origin', async () => {
  const {
    module: { DocumentTree },
  } = await runnerImport<typeof import('../src/workspace/DocumentTree.tsx')>(
    './src/workspace/DocumentTree.tsx',
    { configFile: false }
  );
  const page = makeDocument('Notes / 2026');
  const mdx = makeDocument('Guide', {
    ...page.content,
    attrs: { format: 'mdx' },
  });
  const github = {
    ...makeDocument('Quickstart', mdx.content),
    githubUrl: 'https://github.com/org/repo/blob/main/quickstart.mdx',
  };
  const html = renderToStaticMarkup(
    createElement(DocumentTree, {
      docs: [page, mdx, github],
      active: mdx.id,
      folders: [
        { path: 'Archive', files: [] },
        { path: 'Design', files: [] },
        { path: 'Design/Drafts', files: [github.id, mdx.id] },
      ],
      open() {},
      add() {},
      request() {},
      reorder() {},
      saveFolders() {},
    })
  );
  assert.doesNotMatch(html, /<button\b(?:(?!<\/button>).)*<button\b/s);
  assert.match(html, /data-folder="" aria-expanded="true"/);
  assert.match(html, /data-folder="Archive" aria-expanded="true"/);
  assert.doesNotMatch(html, /<fieldset[^>]*aria-label="Archive"/);
  assert.match(
    html,
    /data-folder="Design".*data-folder="Design\/Drafts".*aria-label="Guide · MDX".*aria-label="Quickstart · GitHub · MDX".*aria-label="Notes \/ 2026 · GT Page document"/s
  );
  assert.equal(html.match(/class="file-type">MDX/g)?.length, 2);
  assert.equal(html.match(/aria-current="page"/g)?.length, 1);
  assert.equal(html.match(/data-file=/g)?.length, 3);
  assert.match(html, /disabled="" title="Move the contents out/);
});

test('Writing follows the outer window until a width is saved', () => {
  for (const [viewport, expected] of [
    [1024, 260],
    [1280, 260],
    [1440, 288],
    [1600, 320],
    [1920, 320],
  ] as const) {
    assert.equal(panelWidth('writing', viewport, null), expected);
    assert.equal(panelWidth('writing', viewport, 352), 352);
  }
  assert.equal(panelWidth('library', 1440, null), 252);
});

test('dragging moves the divider in the same direction on either side', () => {
  assert.equal(resizedWidth('library', 264, 40, 1440), 304);
  assert.equal(resizedWidth('writing', 288, 40, 1440), 248);
  assert.equal(resizedWidth('writing', 288, -40, 1440), 328);
  assert.equal(resizedWidth('writing', 288, 800, 1440), 240);
  assert.equal(resizedWidth('library', 240, 800, 1440), 420);
});

test('ignore invalid preferences and limit widths without discarding a desktop preference', () => {
  for (const value of [null, -2, '350', {}, NaN, Infinity])
    assert.equal(panelWidth('writing', 1440, value), 288);
  for (const side of ['writing', 'library'] as const) {
    const saved = 400;
    assert.ok(panelWidth(side, 320, saved) <= 320 * 0.92);
    assert.equal(panelWidth(side, 1440, saved), saved);
    assert.equal(panelWidth(side, 1440, 1e9), widthRange(side, 1440).max);
  }
});

test('the open Google Doc has its own mark and non-sortable tabs under Documents', async () => {
  const {
    module: { DocumentTree },
  } = await runnerImport<typeof import('../src/workspace/DocumentTree.tsx')>(
    './src/workspace/DocumentTree.tsx',
    { configFile: false }
  );
  const local = makeDocument('My draft');
  const tab = {
    id: 'first',
    title: 'Overview',
    depth: 0,
    content: local.content,
    paragraphs: [],
  };
  const child = { ...tab, id: 'second', title: 'Notes', depth: 1 };
  const doc = { id: 'drive', title: 'Project plan', tabs: [tab, child] };
  const metadata = {
    canCopy: false,
    canEdit: false,
    canComment: false,
    version: '1',
  };
  const html = renderToStaticMarkup(
    createElement(DocumentTree, {
      docs: [local],
      active: '',
      folders: [],
      google: { file: { doc, tab: child, metadata }, busy: true, select() {} },
      open() {},
      add() {},
      request() {},
      reorder() {},
      saveFolders() {},
    })
  );
  assert.match(
    html,
    /aria-label="Project plan · Google Docs".*fill="#4285f4".*aria-label="Document tabs"/s
  );
  assert.match(html, /title="Notes" aria-current="page" disabled=""/);
  assert.equal(html.match(/aria-current="page"/g)?.length, 1);
  assert.equal(html.match(/data-file=/g)?.length, 1);
  assert.equal(html.match(/More actions for/g)?.length, 1);
});

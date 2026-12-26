import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { panelWidth, resizedWidth, widthRange } from '../src/editor/sidebar.ts';
import { makeDocument } from '../src/library/documents.ts';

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

test('each document has a separate, initially closed menu with Delete', async () => {
  const {
    module: { DocumentList },
  } = await runnerImport<typeof import('../src/workspace/DocumentList.tsx')>(
    './src/workspace/DocumentList.tsx',
    { configFile: false }
  );
  const draft = makeDocument();
  const notes = makeDocument('Notes');
  const automatic = makeDocument('', {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Rain' }] }],
  });
  for (const docs of [[draft], [draft, notes, automatic]]) {
    const html = renderToStaticMarkup(
      createElement(DocumentList, {
        docs,
        active: draft.id,
        open() {},
        requestDelete() {},
        reorder() {},
      })
    );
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

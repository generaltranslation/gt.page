import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import type { Mode } from '../src/workspace/Dialog.tsx';

const doc = {
  formatVersion: 2 as const,
  id: 'draft',
  title: 'First draft',
  content: { type: 'doc', content: [{ type: 'paragraph' }] },
  createdAt: 1,
  updatedAt: 1,
};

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

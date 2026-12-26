import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';

test('the initial workspace renders controls before storage or an editor exists', async () => {
  const {
    module: { getRouter },
  } = await runnerImport<typeof import('../src/router.tsx')>(
    './src/router.tsx',
    { configFile: false }
  );

  async function initialPage(url: string) {
    const router = getRouter();
    router.update({ history: createMemoryHistory({ initialEntries: [url] }) });
    await router.load();
    return renderToStaticMarkup(createElement(RouterProvider, { router }));
  }

  for (const url of [
    '/',
    '/?safe',
    '/?agent=chatgpt&safe=1',
    '/gh/github.com/owner/project/blob/main/README.md',
    '/gh/https:/github.com/owner/project/blob/main/guide.mdx?agent=chatgpt',
  ]) {
    const html = await initialPage(url);
    assert.match(html, /<div [^>]*inert=""[^>]*aria-busy="true">/);
    assert.match(html, /<header[^>]*>.*gt\.page.*Version history.*<\/header>/s);
    assert.match(html, /New document/);
    assert.equal(html.includes('Connect ChatGPT'), !url.includes('safe'));
    assert.match(html, /role="toolbar".*Text style.*Font size.*Bold/s);
    assert.doesNotMatch(
      html,
      /Untitled|Saved|Normal text|doc-stats|ProseMirror/
    );
  }
  assert.doesNotMatch(
    await initialPage('/?agent=chatgpt'),
    /<header|role="toolbar"/
  );
});

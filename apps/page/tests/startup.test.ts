import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';

const {
  module: { getRouter },
  dependencies,
} = await runnerImport<typeof import('../src/router.tsx')>('./src/router.tsx', {
  configFile: false,
});

test('the initial workspace leaves Markdown, JSX controls and source editing unloaded', () => {
  const loaded = dependencies
    .filter((path) => path.includes('/editor/'))
    .map((path) => path.split('/').at(-1));
  assert.ok(loaded.includes('Page.tsx'));
  for (const module of [
    'markdown.ts',
    'serializeMarkdown.ts',
    'MdxSource.tsx',
    'MdxControls.tsx',
    'mdxTabs.ts',
    'mdxProps.ts',
    'MdxDocControls.tsx',
    'mdxDocs.ts',
    'mdxDocs.css',
    'mdxEdit.ts',
    'mdx.css',
  ]) {
    assert.ok(!loaded.includes(module), module + ' must load on demand');
  }
});

async function loadRoute(url: string) {
  const router = getRouter();
  router.update({ history: createMemoryHistory({ initialEntries: [url] }) });
  await router.load();
  return router;
}

test('the initial workspace renders controls before storage or an editor exists', async () => {
  async function initialPage(url: string) {
    let router = await loadRoute(url);
    // The server may canonicalize a bare query flag such as ?safe to ?safe=.
    const result = router._serverResult;
    if (result?.type === 'redirect') {
      const location = result.redirect.headers.get('location');
      assert.ok(location);
      router = await loadRoute(location);
    }
    return renderToStaticMarkup(createElement(RouterProvider, { router }));
  }

  for (const url of [
    '/',
    '/?safe',
    '/?agent=chatgpt&safe=1',
    '/https://github.com/owner/project/blob/main/README.md',
    '/https:/generaltranslation.com/en-US/docs/platform/core/v12/quickstart',
    '/https://example.org/guide.mdx',
    '/https://docs.google.com/document/d/example/edit?tab=t.1',
    '/https://github.com/owner/project/blob/main/guide.mdx?agent=chatgpt',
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

test('editor addresses keep both HTTPS slashes and preserve encoded filenames', async () => {
  const file = 'github.com/owner/repo/blob/main/docs/Guide%20%23%201.md';
  const canonical = '/https://' + file;
  const direct = await loadRoute(canonical);
  assert.equal(direct._serverResult?.type, 'render');
  assert.equal(direct.state.location.publicHref, canonical);
  for (const prefix of ['/https:/', '/']) {
    const { _serverResult: result } = await loadRoute(prefix + file);
    assert.equal(result?.type, 'redirect');
    assert.equal(result.redirect.headers.get('location'), canonical);
  }
  const { _serverResult: removed } = await loadRoute('/gh/' + file);
  assert.equal(removed?.type, 'render');
  assert.equal(removed.status, 404);
});

test('Google Docs routes keep the requested tab through URL normalization', async () => {
  const file = 'docs.google.com/document/d/abc-123/edit?tab=t.1';
  const canonical = '/https://' + file;
  const direct = await loadRoute(canonical);
  assert.equal(direct._serverResult?.type, 'render');
  assert.equal(direct.state.location.publicHref, canonical);
  for (const path of [
    '/' + file,
    '/https:/' + file,
    '/' + encodeURIComponent('https://' + file + '&agent=chatgpt#heading=a'),
  ]) {
    const { _serverResult: result } = await loadRoute(path);
    assert.equal(result?.type, 'redirect');
    assert.equal(result.redirect.headers.get('location'), canonical);
  }
});

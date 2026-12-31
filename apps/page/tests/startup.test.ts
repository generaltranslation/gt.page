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
    '/?agent=chatgpt',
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
    assert.match(html, /Connect Google Docs/);
    for (const name of ['terms', 'privacy']) {
      assert.ok(
        html.includes(
          'href="/legal/' + name + '" target="_blank" rel="noopener noreferrer"'
        )
      );
    }
    // The web download link names the desktop services in its tooltip.
    const buttons = Array.from(
      html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs),
      ([, body]) => body!.replace(/<[^>]+>/g, '').trim()
    );
    for (const service of ['ChatGPT', 'GitHub', 'Pangram']) {
      assert.ok(!buttons.includes('Connect ' + service));
      assert.ok(!buttons.includes(service + ' Settings'));
    }
    assert.match(html, /role="toolbar".*Text style.*Font size.*Bold/s);
    assert.doesNotMatch(
      html,
      /Untitled|Saved|Normal text|doc-stats|ProseMirror/
    );
  }
});

async function renderLegalPage(path: string) {
  const router = await loadRoute(path);
  const result = router._serverResult;
  assert.equal(result?.type, 'render');
  assert.equal(result.status, 200);
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  assert.doesNotMatch(html, /<footer\b|class="workspace|aria-busy="true"/);
  const header = html.match(/<header\b[^>]*>(.*?)<\/header>/s)?.[1];
  assert.ok(header);
  const links = [...header.matchAll(/<a\b[^>]*href="([^"]+)"/g)];
  assert.deepEqual(
    links.map((link) => link[1]),
    ['/', '/downloads']
  );
  assert.match(header, /class="identity"[^>]*>gt\.page<\/a>/);
  assert.match(header, /Download GT Page/);
  assert.doesNotMatch(header, /<button\b|<small\b|Connect/);
  return html;
}

test('the public legal index lists both policies without opening the editor', async () => {
  const html = await renderLegalPage('/legal');
  assert.match(html, /<h1>Legal Resources<\/h1>/);
  assert.match(html, /2 published documents/);
  const rows = [...html.matchAll(/class="legal-ledger-row" href="([^"]+)"/g)];
  assert.deepEqual(
    rows.map((row) => row[1]),
    ['/legal/privacy', '/legal/terms']
  );
});

test('both legal pages are public and readable without starting the editor', async () => {
  const pages = {
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
  };
  for (const [name, title] of Object.entries(pages)) {
    const html = await renderLegalPage('/legal/' + name);
    assert.ok(html.includes('<h1>' + title + '</h1>'));
    assert.match(html, /href="\/legal"/);
    assert.match(html, /General Translation, Inc\./);
    const note = html.match(
      /class="legal-document-body"><div class="legal-summary" role="note">(.*?)<\/div>/s
    )?.[1];
    assert.ok(note);
    assert.match(note, /local, open-source word processor/);
    assert.match(
      note,
      /All content, including drafts and version history, stays on your device by default\./
    );
    assert.match(note, /General Translation cannot see anything you write\./);
    const repository = 'https://github.com/generaltranslation/gt.page';
    const links = [...note.matchAll(/<a ([^>]+)>([^<]+)<\/a>/g)];
    assert.deepEqual(
      links.map(([, attributes, label]) => {
        assert.ok(attributes);
        assert.match(attributes, /target="_blank"/);
        assert.match(attributes, /rel="noopener noreferrer"/);
        return [label, attributes.match(/href="([^"]+)"/)?.[1]];
      }),
      [
        ['GitHub', repository],
        ['MIT License', repository + '/blob/main/LICENSE.md'],
      ]
    );
    assert.match(note, /Ask an agent to run, improve, or adapt/);
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.ok(
        html.includes('id="' + target + '"'),
        'Broken link to ' + target
      );
    }
    if (name === 'privacy') {
      assert.match(html, /drive\.file/);
      assert.match(html, /Limited Use/);
      assert.match(html, /mailto:privacy@generaltranslation\.com/);
      assert.match(html, /<h2 id="desktop">Third-Party Services<\/h2>/);
      assert.match(html, /automatic checks are on by default/i);
      assert.doesNotMatch(
        html.replace(note, ''),
        /ChatGPT|OpenAI|Pangram|GitHub/
      );
    } else {
      assert.doesNotMatch(
        html,
        /Writing Suggestions|AI detection|#suggestions/i
      );
      assert.match(
        html,
        /stores local drafts and their version history on your device/
      );
      assert.match(
        html,
        /monitoring and content removal apply only to services we host/
      );
      assert.match(
        html,
        /cannot read or remove drafts stored only on your device/
      );
      assert.match(html, /MIT License/);
      assert.match(html, /connect your own accounts/);
      assert.match(html, /sends text to the provider automatically/);
      assert.match(html, /href="\/legal\/privacy#desktop"/);
    }
  }
});

test('desktop has a refresh button and opens the public policies on gt.page', async () => {
  const {
    module: { OpeningWorkspace },
  } = await runnerImport<typeof import('../src/workspace/WorkspaceShell.tsx')>(
    './src/workspace/WorkspaceShell.tsx',
    {
      configFile: false,
      define: {
        'import.meta.env.GT_PAGE_DESKTOP': JSON.stringify('true'),
        location: JSON.stringify({ origin: 'gtpage://app' }),
      },
    }
  );
  const html = renderToStaticMarkup(
    createElement(OpeningWorkspace, { safe: false })
  );
  assert.match(
    html,
    /<button[^>]*aria-label="Refresh GT Page">gt\.page<\/button>/
  );
  assert.match(html, /href="https:\/\/gt\.page\/legal\/terms"/);
  assert.match(html, /href="https:\/\/gt\.page\/legal\/privacy"/);
});

test('the web router has no desktop connection endpoints', async () => {
  for (const path of [
    '/github',
    '/auth/github/start',
    '/auth/github/callback',
    '/auth/callback',
    '/auth/chatgpt',
    '/auth/tools',
    '/auth/launch',
    '/mcp',
  ]) {
    const { _serverResult: result } = await loadRoute(path);
    assert.equal(result?.type, 'render');
    assert.equal(result.status, 404, path);
  }
});

test('editor addresses keep both HTTPS slashes and preserve encoded filenames', async () => {
  const file = 'github.com/owner/repo/blob/main/docs/Guide%20%23%201.md';
  const canonical = '/https://' + file;
  const direct = await loadRoute(canonical);
  assert.equal(direct._serverResult?.type, 'render');
  assert.equal(direct.state.location.publicHref, canonical);
  const { _serverResult: result } = await loadRoute('/' + file);
  assert.equal(result?.type, 'redirect');
  assert.equal(result.redirect.headers.get('location'), canonical);
  const { _serverResult: removed } = await loadRoute('/gh/' + file);
  assert.equal(removed?.type, 'render');
  assert.equal(removed.status, 404);
});

test('a host that collapses HTTPS slashes cannot trigger a redirect loop', async () => {
  for (const file of [
    'github.com/owner/repo/blob/main/docs/Guide%20%23%201.md',
    'docs.google.com/document/d/abc-123/edit?tab=t.1',
    'example.org/guide.mdx',
  ]) {
    const bare = await loadRoute('/' + file);
    const result = bare._serverResult;
    assert.equal(result?.type, 'redirect');
    const location = result.redirect.headers.get('location');
    assert.equal(location, '/https://' + file);
    const normalized = location.replace('://', ':/');
    const router = await loadRoute(normalized);
    assert.equal(router._serverResult?.type, 'render');
    assert.equal(router._serverResult.status, 200);
    assert.equal(router.state.location.publicHref, normalized);
  }
});

test('Google Docs routes keep the requested tab through URL normalization', async () => {
  const file = 'docs.google.com/document/d/abc-123/edit?tab=t.1';
  const canonical = '/https://' + file;
  const direct = await loadRoute(canonical);
  assert.equal(direct._serverResult?.type, 'render');
  assert.equal(direct.state.location.publicHref, canonical);
  for (const path of [
    '/' + file,
    '/' + encodeURIComponent('https://' + file + '&agent=chatgpt#heading=a'),
  ]) {
    const { _serverResult: result } = await loadRoute(path);
    assert.equal(result?.type, 'redirect');
    assert.equal(result.redirect.headers.get('location'), canonical);
  }
});

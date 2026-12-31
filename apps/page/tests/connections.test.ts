import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { connectionContent } from '../src/workspace/connectionPage.ts';
import { connectionMarks } from '../src/workspace/brandPaths.ts';

async function library(origin: string, desktopBuild: boolean) {
  const { module } = await runnerImport<
    typeof import('../src/workspace/Connections.tsx')
  >('./src/workspace/Connections.tsx', {
    configFile: false,
    define: {
      'import.meta.env.GT_PAGE_DESKTOP': JSON.stringify(String(desktopBuild)),
      location: JSON.stringify({ origin }),
    },
  });
  return module.Connections;
}

const setup = { open: false, on: true, choose() {}, leave() {} };

test('the web Library initially offers a neutral download before its only connection, Google Docs', async () => {
  const { module: marks } = await runnerImport<
    typeof import('../src/workspace/BrandMarks.tsx')
  >('./src/workspace/BrandMarks.tsx', { configFile: false });
  const icons = [marks.ChatGPTMark, marks.GitHubMark, marks.PangramMark]
    .map((mark) => renderToStaticMarkup(createElement(mark)))
    .join('');
  for (const [origin, desktopBuild] of [
    ['http://127.0.0.1:9465', false],
    ['https://gt.page', false],
    ['gtpage://app', false],
    ['gtpage://other', true],
    ['http://127.0.0.1:9465', true],
  ] as const) {
    const Connections = await library(origin, desktopBuild);
    const html = renderToStaticMarkup(
      createElement(Connections, {
        safe: false,
      })
    );
    assert.match(
      html,
      /href="\/downloads".*Download GT Page.*<\/a>.*Connect Google Docs/s
    );
    assert.doesNotMatch(
      html,
      /<button[^>]*>.*?Connect (?:ChatGPT|GitHub|Pangram)<\/button>/s
    );
    assert.ok(
      html.includes(
        `<span>Download GT Page</span><small aria-hidden="true">Connect${icons}</small>`
      )
    );
    assert.match(
      html,
      /title="Connect ChatGPT, GitHub and Pangram in the GT Page desktop app"/
    );
  }
});

test('the desktop library lists each connection with a distinct decorative mark', async () => {
  const Connections = await library('gtpage://app', true);
  const html = renderToStaticMarkup(
    createElement(Connections, {
      safe: false,
    })
  );
  assert.doesNotMatch(html, /href="\/download/);
  const buttons = Array.from(
    html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs),
    (match) => match[1] ?? ''
  );
  assert.deepEqual(
    buttons.map((button) => button.replace(/<[^>]+>/g, '').trim()),
    [
      'Connect Google Docs',
      'Connect GitHub',
      'Connect ChatGPT',
      'Connect Pangram',
    ]
  );
  const marks = buttons.map(
    (button) => button.match(/<svg\b[^>]*aria-hidden="true".*?<\/svg>/s)?.[0]
  );
  assert.ok(marks.every(Boolean));
  assert.equal(new Set(marks).size, buttons.length);
  for (const [provider, index] of [
    ['google', 0],
    ['chatgpt', 2],
    ['pangram', 3],
  ] as const) {
    const art = connectionContent(provider);
    const globe = art.indexOf('src="/gt-logo.svg"');
    assert.ok(globe > 0);
    for (const { fill, d } of connectionMarks[provider].paths) {
      for (const svg of [marks[index]!, art.slice(0, globe)]) {
        assert.ok(svg.includes(`d="${d}"`), provider);
        assert.ok(svg.includes(`fill="${fill}"`), provider);
      }
    }
  }
});

test('connected Google Docs and GitHub each have one Settings entry in the Library', async () => {
  const Connections = await library('gtpage://app', true);
  const html = renderToStaticMarkup(
    createElement(Connections, {
      safe: true,
      google: {
        connected: true,
        busy: false,
        settings() {},
      } as import('../src/workspace/useGoogleDocs.ts').GoogleControls,
      github: {
        login: 'writer',
        sync: {
          pushing: false,
        } as import('../src/workspace/useGitHubSync.ts').GitHubSync,
        go() {},
      },
    })
  );
  assert.deepEqual(
    Array.from(html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs), (match) =>
      match[1]!.replace(/<[^>]+>/g, '').trim()
    ),
    ['Google Docs Settings', 'GitHub Settings']
  );
});

test('busy settings replace the provider mark and keep the button name', async () => {
  const Connections = await library('gtpage://app', true);
  const status = { connected: true, enabled: false, model: '', pending: false };
  const account = {
    setup,
    busy: true,
    error: '',
    clearError() {},
    connect() {},
    end() {},
  };
  const html = renderToStaticMarkup(
    createElement(Connections, {
      safe: false,
      google: {
        connected: true,
        busy: true,
        settings() {},
      } as import('../src/workspace/useGoogleDocs.ts').GoogleControls,
      account: {
        ...account,
        status,
        refresh: async () => status,
        update: async () => status,
      },
      pangram: {
        ...account,
        ...status,
        problem: '',
        unavailable: '',
        scanning: false,
        stop() {},
        update: async () => true,
      },
    })
  );
  const busy = Array.from(
    html.matchAll(/<button[^>]*aria-busy="true"[^>]*>(.*?)<\/button>/gs),
    (match) => match[1]!
  );
  assert.deepEqual(
    busy.map((button) => button.replace(/<[^>]+>/g, '')),
    ['Google Docs Settings', 'ChatGPT Settings', 'Pangram Settings']
  );
  for (const button of busy) {
    assert.equal(button.match(/<svg\b/g)?.length, 1);
    assert.match(button, /lucide-loader-circle/);
  }
  assert.doesNotMatch(html, /loading-shimmer|warning/);
});

test('Pangram Settings stays available and the Library shows nothing below it', async () => {
  const Connections = await library('gtpage://app', true);
  function render(scanning: boolean, problem = '') {
    return renderToStaticMarkup(
      createElement(Connections, {
        safe: false,
        pangram: {
          connected: true,
          enabled: true,
          pending: false,
          busy: false,
          scanning,
          error: '',
          problem,
          unavailable: '',
          async update() {
            return true;
          },
          stop() {},
          clearError() {},
          setup,
          connect() {},
          end() {},
        },
      })
    );
  }
  for (const html of [
    render(true),
    render(false),
    render(false, 'Insufficient credits'),
  ]) {
    assert.match(html, /Pangram Settings/);
    assert.doesNotMatch(
      html,
      /<output|assistant-help|Checking with Pangram|Insufficient credits|lucide-loader-circle/
    );
  }
});

test('ChatGPT Settings stays available when connected, including paused and deferred profiles', async () => {
  const Connections = await library('gtpage://app', true);
  function render(
    connected: boolean,
    enabled: boolean,
    deferred = false,
    safe = false
  ) {
    const status = {
      connected,
      enabled,
      pending: false,
      model: '',
      deferred,
    };
    return renderToStaticMarkup(
      createElement(Connections, {
        safe,
        account: {
          status,
          setup,
          busy: false,
          error: '',
          clearError() {},
          connect() {},
          end() {},
          refresh: async () => status,
          update: async () => status,
        },
      })
    );
  }
  for (const [connected, enabled, deferred] of [
    [false, false, false],
    [false, false, true],
    [true, true, false],
    [true, false, false],
    [true, false, true],
  ] as const) {
    const html = render(connected, enabled, deferred);
    assert.deepEqual(html.match(/Connect ChatGPT|ChatGPT Settings/g), [
      connected ? 'ChatGPT Settings' : 'Connect ChatGPT',
    ]);
    assert.doesNotMatch(
      html,
      /Customize with ChatGPT|Copy prompt instead|End customization/
    );
  }
  const safe = render(true, true, false, true);
  assert.doesNotMatch(safe, /ChatGPT|Pangram/);
  assert.match(safe, /Connect Google Docs/);
});

test('browser sign-in shows progress, cancellation and errors in the Library', async () => {
  const Connections = await library('gtpage://app', true);
  function render(pending: boolean) {
    const status = {
      connected: false,
      enabled: false,
      pending,
      model: '',
      savedEmail: 'writer@example.org',
      notice: pending ? '' : 'ChatGPT sign-in expired',
    };
    return renderToStaticMarkup(
      createElement(Connections, {
        safe: false,
        account: {
          status,
          setup,
          busy: false,
          error: '',
          clearError() {},
          connect() {},
          end() {},
          refresh: async () => status,
          update: async () => status,
        },
        pangram: {
          connected: false,
          enabled: false,
          pending,
          busy: false,
          scanning: false,
          problem: '',
          error: pending ? '' : 'Pangram sign-in expired',
          unavailable: '',
          async update() {
            return true;
          },
          stop() {},
          clearError() {},
          setup,
          connect() {},
          end() {},
        },
      })
    );
  }
  const pending = render(true);
  assert.doesNotMatch(pending, /<dialog|Use another account/);
  assert.equal(pending.match(/loading-shimmer">Finish in browser/g)?.length, 2);
  const retry = render(false);
  assert.doesNotMatch(retry, /<dialog|Finish in browser/);
  assert.match(retry, /writer@example.org.*Use another account/);
  for (const name of ['ChatGPT', 'Pangram']) {
    assert.ok(pending.includes('aria-label="Cancel ' + name + ' sign-in"'));
    assert.match(
      retry,
      new RegExp('role="alert"[^>]*>' + name + ' sign-in expired')
    );
    assert.ok(retry.includes('Connect ' + name));
  }
});

test('the first HTML names the platform the server detected', async () => {
  const {
    module: { createElement: element, renderToStaticMarkup: render, ...module },
  } = await runnerImport<{
    createElement: typeof createElement;
    renderToStaticMarkup: typeof renderToStaticMarkup;
    DownloadPage: typeof import('../src/workspace/DownloadPage.tsx').DownloadPage;
    RequestedDownload: typeof import('../src/workspace/useDownload.ts').RequestedDownload;
  }>('virtual:download', {
    configFile: false,
    plugins: [
      {
        name: 'download',
        resolveId: (id) => (id === 'virtual:download' ? '\0' + id : undefined),
        load: (id) =>
          id === '\0virtual:download'
            ? `export { createElement } from 'react';
               export { renderToStaticMarkup } from 'react-dom/server';
               export { DownloadPage } from '/src/workspace/DownloadPage.tsx';
               export { RequestedDownload } from '/src/workspace/useDownload.ts';`
            : undefined,
      },
    ],
  });
  for (const [value, href, label] of [
    [undefined, '/downloads', 'Download GT Page'],
    ['macos', '/download?platform=macos', 'Download for macOS'],
    ['windows', '/download?platform=windows', 'Download for Windows'],
    ['linux-x64', '/download?platform=linux-x64', 'Download for Linux'],
  ] as const) {
    for (const variant of ['library', 'header'] as const) {
      const html = render(
        element(
          module.RequestedDownload,
          { value },
          element(module.DownloadPage, { variant })
        )
      );
      assert.ok(html.includes(`href="${href}"`));
      assert.ok(html.includes(`<span>${label}</span>`));
      if (variant === 'header') assert.doesNotMatch(html, /Connect|<small/);
      else assert.match(html, /<small[^>]*>Connect/);
    }
  }
});

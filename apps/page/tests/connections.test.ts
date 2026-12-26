import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';

const google = {
  busy: false,
  saving: false,
  connected: false,
  prepare() {},
  open() {},
  disconnect() {},
};

test('the library lists Google Docs and ChatGPT with distinct decorative marks', async () => {
  const {
    module: { Connections },
  } = await runnerImport<typeof import('../src/workspace/Connections.tsx')>(
    './src/workspace/Connections.tsx',
    { configFile: false }
  );
  const html = renderToStaticMarkup(
    createElement(Connections, {
      google,
      safe: false,
      desktop: {
        connection: undefined,
        connect() {},
        disconnect() {},
      },
    })
  );
  const buttons = Array.from(
    html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs),
    (match) => match[1] ?? ''
  );
  assert.deepEqual(
    buttons.map((button) => button.replace(/<[^>]+>/g, '').trim()),
    ['Connect Google Docs', 'Connect ChatGPT']
  );
  const marks = buttons.map(
    (button) => button.match(/<svg\b[^>]*aria-hidden="true".*?<\/svg>/s)?.[0]
  );
  assert.ok(marks.every(Boolean));
  assert.equal(new Set(marks).size, 2);
});

test('only an attached ChatGPT session shows Disconnect and safe mode hides ChatGPT', async () => {
  const {
    module: { Connections },
  } = await runnerImport<typeof import('../src/workspace/Connections.tsx')>(
    './src/workspace/Connections.tsx',
    { configFile: false }
  );
  function render(status: 'waiting' | 'connected' | 'failed', safe = false) {
    return renderToStaticMarkup(
      createElement(Connections, {
        safe,
        google,
        desktop: {
          connection: {
            status,
            launch: { href: 'private-link', prompt: 'private-prompt' },
          },
          connect() {},
          disconnect() {},
        },
      })
    );
  }
  const pending = render('waiting');
  assert.match(pending, /Copy prompt instead/);
  assert.doesNotMatch(
    pending,
    /Disconnect|private-link|private-prompt|terminal/i
  );
  const active = render('connected');
  assert.match(active, /Disconnect ChatGPT/);
  assert.doesNotMatch(active, /Copy prompt instead|private-|Cancel/);
  const failed = render('failed');
  assert.match(failed, /reconnect/);
  assert.doesNotMatch(failed, /Copy prompt instead|Disconnect/);
  const safe = render('connected', true);
  assert.doesNotMatch(safe, /ChatGPT/);
  assert.match(safe, /Connect Google Docs/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asset, assetName } from '../src/assets.ts';
import { gtPageClientId } from '../src/githubDevice.ts';
import { createHost, externalLink } from '../src/host.ts';
import { appOrigin, companionOrigin } from '../../page/src/library/platform.ts';

test('custom protocol serves bundled assets and keeps browser helpers separate', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gt-assets-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, 'index.html'), 'editor');
  const app = (path: string) => new URL(path, appOrigin);
  const browser = (path: string) => new URL(path, companionOrigin);
  const response = await asset(dir, app('/?safe=1'));
  assert.equal(await response.text(), 'editor');
  assert.match(
    response.headers.get('content-security-policy')!,
    /script-src 'self' 'wasm-unsafe-eval';/
  );
  assert.equal(
    assetName(app('/assets/worker-ABcdE_123.js'), false),
    'assets/worker-ABcdE_123.js'
  );
  assert.equal(
    assetName(app('/assets/module-abc.wasm'), false),
    'assets/module-abc.wasm'
  );
  for (const [name, type] of [
    ['google.html', 'text/html; charset=utf-8'],
    ['connection.css', 'text/css'],
    ['connection-art.js', 'text/javascript'],
    ['rosetta.jpg', 'image/jpeg'],
  ] as const) {
    await writeFile(join(dir, name), 'asset');
    const response = await asset(dir, browser('/' + name), true);
    assert.equal(response.headers.get('content-type'), type);
    assert.equal(assetName(app('/' + name), false), undefined);
  }
  assert.equal(assetName(browser('/another.jpg'), true), undefined);
  await writeFile(join(dir, 'celsus.png'), 'art');
  const art = await asset(dir, app('/celsus.png'));
  assert.equal(art.headers.get('content-type'), 'image/png');
  assert.equal(assetName(browser('/celsus.png'), true), undefined);
  assert.equal(assetName(app('/another.png'), false), undefined);
  for (const path of [
    '/',
    '/index.html',
    '/preview.html',
    '/vendor.js',
    '/?agent=chatgpt',
    '/companion.html',
  ])
    assert.equal(assetName(browser(path), true), undefined);
  for (const path of [
    '/assets/../../main.cjs',
    '/assets/%2e%2e%2fmain.js',
    '/package.json',
    '/assets/a.html',
    '/fonts/.env',
    '/assets/a.js%00',
  ])
    assert.equal((await asset(dir, app(path))).status, 404);
});

test('ordinary links can leave the window, privileged schemes cannot', () => {
  for (const href of [
    'https://gt.page/',
    'mailto:writer@example.org',
    'http://example.org/',
  ])
    assert.ok(externalLink(href));
  for (const href of [
    'file:///draft',
    'https://name:password@example.org',
    'codex://threads/new',
    'javascript:alert(1)',
    'gtpage://app',
    'data:text/html,test',
  ])
    assert.equal(externalLink(href), false);
});

for (const clientId of [gtPageClientId, 'Iv1.public-test']) {
  test(
    'Connect GitHub opens the device page with the ' +
      (clientId === gtPageClientId ? 'default' : 'overridden') +
      ' public client ID',
    async (t) => {
      const opened: string[] = [];
      const original = process.env.GT_PAGE_GITHUB_CLIENT_ID;
      if (clientId === gtPageClientId)
        delete process.env.GT_PAGE_GITHUB_CLIENT_ID;
      else process.env.GT_PAGE_GITHUB_CLIENT_ID = clientId;
      t.after(() => {
        if (original === undefined) delete process.env.GT_PAGE_GITHUB_CLIENT_ID;
        else process.env.GT_PAGE_GITHUB_CLIENT_ID = original;
      });
      const host = createHost('.', async (url) => {
        opened.push(url);
      });
      t.after(() => host.close());
      const calls = t.mock.method(
        globalThis,
        'fetch',
        async (url: string, init: RequestInit) => {
          assert.equal(url, 'https://github.com/login/device/code');
          assert.equal(String(init.body), 'client_id=' + clientId);
          return Response.json({
            verification_uri: 'https://github.com/login/device',
            user_code: 'ABCD-1234',
            device_code: 'private-device-code',
            expires_in: 900,
            interval: 5,
          });
        }
      );
      const response = await host.handle(
        new Request(appOrigin + '/github', {
          method: 'POST',
          headers: { origin: appOrigin, 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'start' }),
        })
      );
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        code: 'ABCD-1234',
        interval: 5,
      });
      assert.deepEqual(opened, ['https://github.com/login/device']);
      assert.equal(calls.mock.callCount(), 1);
    }
  );
}

test('the desktop no longer launches or pairs an editor customization session', async (t) => {
  const opened: string[] = [];
  const host = createHost('.', async (url) => {
    opened.push(url);
  });
  t.after(() => host.close());
  for (const path of ['/auth/launch', '/auth/tools', '/mcp']) {
    const response = await host.handle(
      new Request(appOrigin + path, {
        method: 'POST',
        headers: { origin: appOrigin, 'content-type': 'application/json' },
        body: JSON.stringify({ href: 'codex://threads/new' }),
      })
    );
    assert.equal(response.status, 404, path);
  }
  assert.deepEqual(opened, []);
});

test('private app routes require the expected origin, scheme and JSON content type', async (t) => {
  const host = createHost('.', async () => {});
  t.after(() => host.close());
  function post(
    origin = appOrigin,
    endpoint = appOrigin,
    mime = 'application/json'
  ) {
    return host.handle(
      new Request(endpoint + '/markdown', {
        method: 'POST',
        headers: { origin, 'content-type': mime },
        body: '{}',
      })
    );
  }
  // Only a trusted request reaches the downloader's body validation.
  assert.equal((await post()).status, 400);
  assert.equal((await post('null')).status, 403);
  assert.equal((await post(companionOrigin)).status, 403);
  assert.equal((await post(appOrigin, 'gtpage://app.invalid')).status, 403);
  assert.equal((await post(appOrigin, appOrigin, 'text/plain')).status, 403);
});

test('only the sign-in tab can bring the editor forward', async (t) => {
  const show = t.mock.fn();
  const host = createHost('.', async () => {}, undefined, show);
  t.after(() => host.close());
  async function post(site?: string) {
    const response = await host.browser(
      new Request(companionOrigin + '/return', {
        method: 'POST',
        headers: site ? { 'sec-fetch-site': site } : {},
      })
    );
    return response.status;
  }
  assert.equal(await post(), 403);
  assert.equal(await post('cross-site'), 403);
  assert.equal(await post('same-site'), 403);
  assert.equal(show.mock.callCount(), 0);
  assert.equal(await post('same-origin'), 204);
  assert.equal(show.mock.callCount(), 1);
});

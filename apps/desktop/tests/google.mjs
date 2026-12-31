import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, rm, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { companionOrigin } from '../../page/src/library/platform.ts';
import { desktopLauncher, desktopWindow, verifyBackground } from './launch.mjs';
import { mockGoogle } from './googleFixture.mjs';

const desktop = resolve(import.meta.dirname, '..');
const source = resolve(desktop, '../page');
const vite = createRequire(join(source, 'package.json'))('vite');
const cwd = process.cwd();
const dir = await mkdtemp(join(tmpdir(), 'gt-page-google-'));
const pageDir = join(dir, 'apps/page');
const appDir = join(dir, 'apps/desktop');

// Build disposable clients. Never copy .env or replace a developer's builds.
async function build() {
  for (const name of [
    'desktop',
    'public',
    'scripts/graderMetadata.ts',
    'src',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'vite.desktop.config.ts',
  ])
    await cp(join(source, name), join(pageDir, name), { recursive: true });
  await symlink(
    join(source, 'node_modules'),
    join(pageDir, 'node_modules'),
    'junction'
  );
  for (const name of [
    'package.json',
    'dist/main.cjs',
    'dist/preload.cjs',
    'dist/icon.png',
  ])
    await cp(join(desktop, name), join(appDir, name));
  process.chdir(pageDir);
  Object.assign(process.env, {
    VITE_GOOGLE_CLIENT_ID: 'test-client',
    VITE_GOOGLE_DESKTOP_CLIENT_ID: '',
    VITE_GOOGLE_API_KEY: 'test-key',
    VITE_GOOGLE_APP_ID: '1234',
  });
  const config = {
    logLevel: 'error',
    envDir: false,
    cacheDir: join(dir, 'cache'),
  };
  await vite.build({ ...config, configFile: 'vite.desktop.config.ts' });
  const builder = await vite.createBuilder(config);
  await builder.buildApp();
  return vite.preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
}

function click(page, name) {
  return page.getByRole('button', { name, exact: true }).click();
}

function librarySettings(page) {
  return page
    .getByRole('complementary', { name: 'Library' })
    .getByRole('button', { name: 'Google Docs Settings' });
}

async function start(page, label) {
  if (label === 'Open Google Doc') {
    await librarySettings(page).click();
    const open = page.getByRole('button', { name: label, exact: true });
    assert.ok(await open.evaluate((button) => button.matches(':focus')));
    await page.keyboard.press('Enter');
    return;
  }
  await click(page, label);
}

async function authorize(page, label, browser, app) {
  if (!app) return start(page, label);
  // Cancelling must leave the desktop ready for a fresh invitation.
  await handoff(page, label, browser, app, 'cancel');
  if (label === 'Connect Google Docs') {
    await handoff(page, label, browser, app, 'abandon');
    await handoff(page, label, browser, app, 'retry');
  }
  await handoff(page, label, browser, app, 'complete');
}

// Capture shell.openExternal before touching any account control. Exercise the
// real loopback exchange in a headless browser instead of opening an OS tab.
async function handoff(page, label, browser, app, action) {
  await app.evaluate(({ shell }) => {
    globalThis.invite = new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Missing browser invitation')),
        10000
      );
      shell.openExternal = async (url) => {
        clearTimeout(timeout);
        resolve(url);
      };
    });
  });
  await start(page, label);
  const url = new URL(await app.evaluate(() => globalThis.invite));
  assert.equal(url.origin, companionOrigin);
  assert.equal(url.pathname, '/google.html');
  if (action === 'abandon') {
    // A closed provider tab may never reach the callback.
    await click(page, 'Cancel Google sign-in');
    await page.getByRole('button', { name: label, exact: true }).waitFor();
    // A renderer abort alone can leave the invitation active in Electron.
    const response = await fetch(companionOrigin + '/google/claim', {
      method: 'POST',
      headers: { origin: companionOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ claim: url.hash.slice(1) }),
    });
    assert.equal(response.status, 410);
    return;
  }
  const tab = await browser.newPage();
  const heading = (name) =>
    tab.getByRole('heading', { level: 1, name, exact: true }).waitFor();
  const cancel = action !== 'complete';
  try {
    await mockGoogle(tab, {
      cancelPicker: cancel,
      blockSignIn: cancel,
      // Closing Google's popup after the keyboard retry leaves the next
      // attempt free to exercise successful sign-in without a second click.
      closeSignIn: action === 'retry',
    });
    await tab.goto(url.href);
    if (label === 'Connect Google Docs') {
      if (cancel) {
        const signIn = tab.getByRole('button', { name: 'Sign in with Google' });
        await signIn.waitFor();
        await heading(label);
        assert.ok(await signIn.evaluate((button) => button.matches(':focus')));
        if (action === 'retry') await tab.keyboard.press('Enter');
        else await click(tab, 'Cancel');
      }
      await heading(cancel ? 'Sign-in cancelled' : 'Google Docs connected');
      const attempts = await tab.evaluate(() => window.google.activations);
      assert.equal(attempts.length, action === 'retry' ? 2 : 1);
      if (action === 'retry') assert.equal(attempts[1], true);
    } else {
      await heading(cancel ? 'No document selected' : 'Document selected');
    }
    await tab
      .getByRole('status')
      .filter({ hasText: 'You can close this tab safely.' })
      .waitFor();
    assert.equal(await tab.getByRole('button').count(), 1);
    // Keep the tab for the remaining checks.
    await tab.evaluate(() => {
      window.close = () => (document.body.dataset.closed = 'true');
    });
    const returned = tab.waitForResponse(companionOrigin + '/return');
    await click(tab, 'Return to GT Page');
    assert.equal((await returned).status(), 204);
    await tab.locator('body[data-closed]').waitFor();
    assert.equal(new URL(tab.url()).hash, '');
    if (action === 'retry') {
      // The picture is local and decorative. Its credit is keyboard accessible.
      await tab.waitForFunction(() => {
        const canvas = document.querySelector('.connection-picture');
        return canvas.width === Math.ceil(canvas.getBoundingClientRect().width);
      });
      const credit = tab.getByText('The Rosetta Stone', { exact: true });
      await tab.locator('summary').press('Enter');
      await credit.waitFor();
      await tab.keyboard.press('Escape');
      await credit.waitFor({ state: 'hidden' });
      await tab.setViewportSize({ width: 375, height: 667 });
      assert.ok(await tab.locator('.connection-picture').isHidden());
      await heading('Sign-in cancelled');
    }
    if (cancel && label === 'Connect Google Docs') {
      await tab.reload();
      await heading('Google Docs didn’t connect');
      assert.equal(await tab.getByRole('button').count(), 0);
    }
  } finally {
    await tab.close();
  }
}

async function exercise(page, browser, app) {
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => console.error(e.message));
  const state = await mockGoogle(page);
  state.picked.canCopy = false;
  if (!app) await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('.ProseMirror');
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await authorize(page, 'Connect Google Docs', browser, app);
  const settings = librarySettings(page);
  await settings.click();
  const dialog = page.getByRole('dialog', { name: 'Google Docs Settings' });
  await dialog.waitFor();
  const disconnect = dialog.getByRole('button', {
    name: 'Disconnect Google Docs',
  });
  const open = dialog.getByRole('button', { name: 'Open Google Doc' });
  const button = await disconnect.boundingBox();
  const done = await dialog.getByRole('button', { name: 'Done' }).boundingBox();
  const last = await open.boundingBox();
  assert.ok(last.y + last.height < button.y);
  assert.ok(button.x + button.width < done.x);
  assert.ok(await open.evaluate((element) => element.matches(':focus')));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.ok(await settings.evaluate((button) => button.matches(':focus')));
  await settings.press('Enter');
  await click(page, 'New Google Doc');
  assert.equal(await page.getByRole('dialog').count(), 1);
  if (!app)
    assert.deepEqual(await page.evaluate(() => window.google.activations), [
      true,
    ]);
  const input = page.getByLabel('Document name', { exact: true });
  await input.fill('Weekly report');
  await input.press('Enter');
  const menu = page.locator('.google-menu > button');
  await menu.filter({ hasText: 'Weekly report' }).waitFor();

  const editor = page.locator('.ProseMirror[contenteditable=true]');
  await editor.focus();
  const saved = page.waitForResponse(/\/created:batchUpdate/);
  await page.keyboard.insertText('Written in GT Page');
  await saved;
  await page.locator('.google-state[aria-label="Saved to Google"]').waitFor();
  assert.equal(state.created.text, 'Written in GT Page');
  await menu.click();
  await click(page, 'Rename');
  await input.fill('Renamed in Drive');
  await input.press('Enter');
  await menu.filter({ hasText: 'Renamed in Drive' }).waitFor();
  assert.equal(state.created.name, 'Renamed in Drive');

  // A failed picker handoff must wait for a newer dialog to close before
  // returning focus to Google Docs Settings for a retry.
  if (!app) {
    const picked = /\/drive\/v3\/files\/picked\?/;
    const release = Promise.withResolvers();
    await page.route(
      picked,
      async (route) => {
        await release.promise;
        await route.abort();
      },
      { times: 1 }
    );
    const pending = page.waitForRequest(picked);
    await start(page, 'Open Google Doc');
    await pending;
    await click(page, 'Settings');
    const about = page.getByRole('dialog', { name: 'Settings', exact: true });
    const close = about.getByRole('button', { name: 'Close' });
    await close.focus();
    const loading = page
      .locator('.library button[aria-busy="true"]')
      .filter({ hasText: 'Google Docs Settings' });
    await loading.waitFor({ state: 'attached' });
    release.resolve();
    await loading.waitFor({ state: 'detached' });
    assert.equal(await page.locator('dialog[open]').count(), 1);
    assert.ok(await close.evaluate((element) => element.matches(':focus')));
    await page.keyboard.press('Escape');
    await about.waitFor({ state: 'detached' });
    await dialog
      .getByRole('alert')
      .filter({ hasText: 'reach Google' })
      .waitFor();
    assert.ok(await open.evaluate((element) => element.matches(':focus')));
    await page.keyboard.press('Enter');
  } else {
    await authorize(page, 'Open Google Doc', browser, app);
  }
  await editor.filter({ hasText: 'Chosen in Picker' }).waitFor();
  if (app) {
    // With copying blocked, Pangram's first enabled action is Disconnect.
    // Enter on open must dismiss the dialog without running that action.
    await click(page, 'Pangram Settings');
    const pangram = page.getByRole('dialog', { name: 'Pangram Settings' });
    assert.ok(
      await pangram.getByRole('button', { name: 'Cancel check' }).isDisabled()
    );
    assert.ok(
      await pangram
        .getByRole('button', { name: 'Cancel', exact: true })
        .evaluate((el) => el.matches(':focus'))
    );
    await page.keyboard.press('Enter');
    await pangram.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Pangram Settings' }).waitFor();
  }
  await settings.click();
  await page.route(/\/drive\/v3\/files\?/, (route) => route.abort(), {
    times: 1,
  });
  const recent = dialog.getByRole('button', { name: 'Recent Google Docs' });
  const before = await recent.boundingBox();
  await recent.click();
  await dialog.getByRole('alert').filter({ hasText: 'reach Google' }).waitFor();
  assert.deepEqual(await recent.boundingBox(), before);
  assert.equal(await page.locator('.google-feedback').count(), 0);
  await click(page, 'Recent Google Docs');
  await page.getByRole('radio', { name: 'Renamed in Drive' }).check();
  await click(page, 'Open');
  await editor.filter({ hasText: 'Written in GT Page' }).waitFor();
  state.created.text = 'A collaborator edited this in Docs';
  state.created.version++;
  await editor.filter({ hasText: state.created.text }).waitFor();

  if (app)
    await app.evaluate(() => {
      globalThis.fetch = async (url, options) => {
        if (
          url !== 'https://oauth2.googleapis.com/revoke' ||
          options.body.get('token') !== 'test-token'
        )
          throw new Error('Unexpected request');
        return new Response();
      };
    });
  else
    await page.evaluate(() => {
      window.google.accounts.oauth2.revoke = (token, done) =>
        done({ successful: token === 'test-token' });
    });
  await menu.click();
  const fileMenu = page.locator('.google-menu');
  assert.equal(await fileMenu.getByText('Disconnect Google Docs').count(), 0);
  await fileMenu.getByRole('button', { name: 'Google Docs Settings' }).click();
  await disconnect.click();
  await page.getByRole('button', { name: 'Connect Google Docs' }).waitFor();
  assert.equal(await settings.count(), 0);
  assert.equal(await page.locator('.google-feedback').count(), 0);
  console.log(
    (app ? 'Desktop' : 'Web') +
      ' Google sign-in, settings, create, autosave, rename, picker, recent files, incoming changes and disconnect passed.'
  );
}

let browser, server, app;
try {
  server = await build();
  browser = await chromium.launch({
    headless: true,
    channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
  });
  const web = await browser.newPage();
  await exercise(web, browser);
  // Exercise a failed dialog import on the production web build. Retrying
  // must open the original draft's dialog without reloading the editor.
  await web.route('**/assets/Dialog-*.js', (route) => route.abort(), {
    times: 1,
  });
  await web.locator('.file-menu > button').click();
  await click(web, 'Rename');
  await web.getByRole('button', { name: 'Try again' }).waitFor();
  await web.keyboard.press('Enter');
  await web.getByRole('dialog', { name: 'Rename document' }).waitFor();
  await web.keyboard.press('Escape');
  await web.getByRole('dialog').waitFor({ state: 'detached' });
  await web.close();

  const profile = join(dir, 'profile');
  app = await desktopLauncher(undefined, appDir)(profile);
  const page = await desktopWindow(app);
  await verifyBackground(app, profile);
  await page.waitForSelector('.ProseMirror');
  await page.addInitScript(() => {
    const request = window.fetch;
    window.fetch = async (url, init) => {
      if (url !== '/pangram') return request(url, init);
      if (JSON.parse(init.body).action !== 'status')
        throw new Error('Unexpected Pangram request');
      return Response.json({ connected: true, enabled: false, pending: false });
    };
  });
  await page.reload();
  await exercise(page, browser, app);
  await verifyBackground(app, profile);
} finally {
  await app?.close();
  await browser?.close();
  await server?.close();
  process.chdir(cwd);
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
}

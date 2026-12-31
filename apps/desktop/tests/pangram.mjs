import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desktopLauncher, verifyBackground } from './launch.mjs';
import { issuer, resource, callbackUri } from '../src/pangramAuth.ts';

// Only the system browser launch, keychain and off-device API are simulated.
// Use the installed protocol, loopback callback, grader and ProseMirror view.
const profile = await mkdtemp(join(tmpdir(), 'gt-page-pangram-'));
const app = await desktopLauncher(process.argv[2])(profile);
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.waitForSelector('.ProseMirror');
  await verifyBackground(app, profile);
  await app.evaluate(
    ({ safeStorage, shell }, { issuer, resource }) => {
      const vault = new Map();
      safeStorage.isAsyncEncryptionAvailable = async () => true;
      safeStorage.encryptStringAsync = async (data) => {
        const handle = crypto.randomUUID();
        vault.set(handle, data);
        return Buffer.from(handle);
      };
      safeStorage.decryptStringAsync = async (bytes) => ({
        result: vault.get(bytes.toString()),
        shouldReEncrypt: false,
      });
      shell.openExternal = async (url) => {
        globalThis.login = url;
      };
      const oauth = issuer + '/oauth2/';
      globalThis.calls = [];
      globalThis.fetch = async (url, init) => {
        if (
          url ===
          new URL(resource).origin + '/.well-known/oauth-protected-resource'
        )
          return Response.json({ resource, authorization_servers: [issuer] });
        if (url === issuer + '/.well-known/oauth-authorization-server')
          return Response.json({
            issuer,
            registration_endpoint: oauth + 'register',
            authorization_endpoint: oauth + 'authorize',
            token_endpoint: oauth + 'token',
            revocation_endpoint: oauth + 'revoke',
            code_challenge_methods_supported: ['S256'],
          });
        if (url === oauth + 'register')
          return Response.json({ client_id: 'client_gt_page_test' });
        if (url === oauth + 'token' && init.body.get('code') === 'fixture')
          return Response.json({
            access_token: 'test-token',
            refresh_token: 'test-refresh',
            expires_in: 3600,
            token_type: 'Bearer',
          });
        if (url === oauth + 'revoke')
          return new Response(null, { status: 200 });
        if (
          url !== resource ||
          init.headers.Authorization !== 'Bearer test-token'
        )
          throw new Error('Unexpected request');
        const { method, id, params } = JSON.parse(init.body);
        const reply = (result) => Response.json({ jsonrpc: '2.0', id, result });
        if (method === 'initialize')
          return reply({
            protocolVersion: params.protocolVersion,
            capabilities: { tools: {} },
          });
        if (method === 'notifications/initialized')
          return new Response(null, { status: 202 });
        if (method === 'tools/list')
          return reply({
            tools: [
              {
                name: 'check_for_ai',
                inputSchema: { properties: { text: {}, include_segments: {} } },
              },
            ],
          });
        if (method !== 'tools/call' || params.name !== 'check_for_ai')
          throw new Error('Unexpected tool');
        const { text } = params.arguments;
        globalThis.calls.push(text);
        if (globalThis.calls.length === 2) {
          await new Promise((resolve) =>
            init.signal.addEventListener('abort', resolve, { once: true })
          );
          globalThis.aborted = true;
        }
        if (globalThis.calls.length === 3)
          return new Response(null, { status: 402 });
        const quote = 'A line to flag.';
        if (!text.includes(quote))
          return reply({
            structuredContent: {
              stage: 'STAGE_SUCCESS',
              text,
              windows: [{ label: 'Human Written', text }],
            },
          });
        const start = Array.from(text.slice(0, text.indexOf(quote))).length;
        const windows = [
          {
            label: 'AI-Generated',
            confidence: 'High',
            calibrated_confidence: 0.9569,
            text: quote,
            start_index: start,
            end_index: start + quote.length,
          },
        ];
        return reply({
          structuredContent: { stage: 'STAGE_SUCCESS', text, windows },
        });
      };
    },
    { issuer, resource }
  );
  const button = (name) => page.getByRole('button', { name, exact: true });
  const editor = page.locator('.ProseMirror');
  const mark = editor.locator('[class~="gt-pangram.likelyAI"]');
  const automatic = page.getByRole('switch', {
    name: 'Check documents automatically',
  });
  const calls = () => app.evaluate(() => globalThis.calls);
  async function waitForChecks(count) {
    for (
      let i = 0;
      i < 200 && (await app.evaluate(() => globalThis.calls.length)) < count;
      i++
    )
      await page.waitForTimeout(50);
    const checks = await calls();
    assert.equal(checks.length, count);
    return checks;
  }
  const text = '🍏 We quickly left. A line to flag.';
  await editor.click();
  await page.keyboard.insertText(text);
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await button('Connect Pangram').click();
  const setup = page.getByRole('dialog', { name: 'Connect Pangram' });
  const cancel = setup.getByRole('button', { name: 'Cancel Pangram sign-in' });
  await cancel.waitFor();
  assert.ok(await automatic.isChecked());
  const first = await app.evaluate(() => globalThis.login);
  assert.equal(new URL(first).origin, issuer);
  await cancel.press('Enter');
  await setup.waitFor({ state: 'detached' });
  await button('Connect Pangram').press('Enter');
  await cancel.waitFor();
  const login = new URL(await app.evaluate(() => globalThis.login));
  assert.equal(login.origin, issuer);
  assert.notEqual(login.href, first);
  assert.equal(login.searchParams.get('redirect_uri'), callbackUri);
  assert.equal(login.searchParams.get('resource'), resource);
  const callback = new URL(callbackUri);
  callback.search = new URLSearchParams({
    code: 'fixture',
    state: login.searchParams.get('state'),
    iss: issuer,
  });
  const response = await fetch(callback);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Pangram connected/);
  // Connecting alone sends nothing. Turning the switch off keeps it that way.
  await button('Disconnect Pangram').waitFor();
  assert.deepEqual(await calls(), []);
  await automatic.uncheck();
  await button('Done').click();
  await setup.waitFor({ state: 'detached' });
  await button('Pangram Settings').click();
  await page.getByRole('dialog', { name: 'Pangram Settings' }).waitFor();
  await button('Check text').waitFor();
  assert.ok(await button('Save changes').isDisabled());
  assert.equal(await automatic.isChecked(), false);
  assert.deepEqual(await calls(), []);
  await button('Check text').click();
  const note = page
    .locator('article.note')
    .filter({ hasText: 'Likely AI-generated' });
  await note.waitFor();
  assert.equal(await note.count(), 1);
  assert.equal(
    await note.locator('.note-advice').textContent(),
    'Pangram flagged this passage with 95.6% confidence.'
  );
  assert.equal(await note.locator('.note-heading svg').count(), 1);
  assert.equal(await note.locator('.note-heading .swatch').count(), 0);
  assert.equal(await mark.textContent(), 'A line to flag.');
  assert.deepEqual(await calls(), [text]);
  assert.equal(
    await editor.locator('[class~="gt-english.adverb"]').textContent(),
    'quickly'
  );
  await note.locator('.note-select').click();
  assert.equal(await note.getAttribute('aria-current'), 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.insertText(' More.');
  await note.waitFor({ state: 'detached' });
  await page.getByText(/text has changed/).waitFor();
  assert.equal(await app.evaluate(() => globalThis.calls.length), 1);
  await button('Pangram Settings').click();
  await button('Check text').click();
  await waitForChecks(2);
  await button('Pangram Settings').click();
  await button('Cancel check').waitFor();
  assert.ok(await button('Check text').isDisabled());
  await button('Cancel check').click();
  await button('Cancel check').waitFor({ state: 'detached' });
  assert.ok(await button('Check text').isEnabled());
  await page.keyboard.press('Escape');
  for (
    let i = 0;
    i < 80 && !(await app.evaluate(() => globalThis.aborted));
    i++
  )
    await page.waitForTimeout(50);
  assert.equal(await app.evaluate(() => globalThis.aborted), true);
  await button('Pangram Settings').click();
  await button('Check text').click();
  await page.getByText(/Pangram needs API credits/).waitFor();
  assert.equal(await note.count(), 0);
  assert.equal(await app.evaluate(() => globalThis.calls.length), 3);
  const original = await editor.textContent();
  await page.clock.install();
  await page.reload();
  await editor.filter({ hasText: 'quickly' }).waitFor();

  // Only the open draft is sent. The previous draft and the unopened samples
  // stay on this device.
  const samples = await page
    .locator('[data-file]:not([aria-current]) .ellipsis')
    .allTextContents();
  assert.equal(samples.length, 3);
  await button('New document').click();
  const second = 'Another draft. A line to flag.';
  await editor.click();
  await page.keyboard.insertText(second);
  await button('Pangram Settings').click();
  await automatic.check();
  assert.equal((await calls()).length, 3);
  await button('Save changes').click();
  await mark.waitFor();
  await page.clock.runFor(5000);
  await page.waitForTimeout(500);
  const checked = await calls();
  assert.deepEqual(checked.slice(3), [second]);

  // A burst of edits should invalidate the mark immediately but send only
  // the settled text, without taking focus away from the editor.
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText(second + ' One.');
  await mark.waitFor({ state: 'detached' });
  await page.clock.runFor(500);
  await page.keyboard.insertText(' Two.');
  await page.clock.runFor(500);
  assert.deepEqual(await calls(), checked);
  await mark.waitFor();
  const edited = second + ' One. Two.';
  const expected = [...checked, edited];
  assert.deepEqual(await calls(), expected);
  assert.ok(await editor.evaluate((el) => el === document.activeElement));

  // Opening another document checks it. Reloading the renderer must restore
  // its mark without another paid check.
  await page.locator('[data-file]').filter({ hasText: 'quickly' }).click();
  await editor.filter({ hasText: 'quickly' }).waitFor();
  await mark.waitFor();
  expected.push(original);
  assert.deepEqual(await calls(), expected);
  await page.reload();
  await mark.waitFor();
  assert.equal(await editor.textContent(), original);
  assert.deepEqual(await calls(), expected);

  await button('Pangram Settings').click();
  assert.ok(await automatic.isChecked());
  await automatic.uncheck();
  await button('Save changes').click();
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText('Paused. A line to flag.');
  await page.clock.runFor(3000);
  assert.equal(await mark.count(), 0);
  assert.deepEqual(await calls(), expected);
  await button('Pangram Settings').click();
  await button('Disconnect Pangram').click();
  await button('Connect Pangram').waitFor();
  assert.deepEqual(await calls(), expected);
  await verifyBackground(app, profile);
  console.log(
    'Pangram sign-in, manual and automatic checks, notes, cancellation, credits, edits, document switching, cache, pause and logout passed.'
  );
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}

import assert from 'node:assert/strict';

// Only mock the private desktop transport. Exercise the real tree, editor,
// draft storage, diff, confirmation and retry path without a GitHub account.
export async function checkGitHubWorkspace(page) {
  const guide = 'docs/guides/start.md';
  const api = 'packages/sdk/docs/start.mdx';
  const url = 'https://github.com/example/mono/pull/19';
  await page.evaluate(
    ({ guide, api, url }) => {
      const repo = { name: 'example/mono', branch: 'main', private: true };
      const files = {
        [guide]: '# Getting started\n\nInstall the package.\n',
        [api]: '# API guide\n\nChoose a client.\n\n<Example />\n',
      };
      const paths = Array.from(
        { length: 2000 },
        (_, i) => 'translations/en/chapter-' + i + '.md'
      );
      const requests = (window.workspaceRequests = []);
      // A short smoke run would otherwise miss an unintended automatic push.
      const timers = (window.workspaceSchedules = []);
      const schedule = window.setInterval;
      window.setInterval = (fn, delay, ...args) => {
        if ([60_000, 300_000, 900_000].includes(delay)) timers.push(delay);
        return schedule(fn, delay, ...args);
      };
      const send = window.fetch;
      let retry = false;
      window.fetch = async (path, options) => {
        if (path !== '/github') return send(path, options);
        const request = JSON.parse(options.body);
        requests.push(request);
        switch (request.action) {
          case 'start':
            return Response.json({ code: 'WXYZ-ABCD', interval: 0.1 });
          case 'poll':
            return Response.json({ login: 'docs-writer' });
          case 'repos':
            return Response.json({ repos: [repo], more: false });
          case 'repo':
            return Response.json(repo);
          case 'files':
            return Response.json({ files: [...paths, ...Object.keys(files)] });
          case 'read':
            if (!Object.hasOwn(files, request.path))
              return Response.json({ error: 'missing' }, { status: 404 });
            return Response.json({
              text: files[request.path],
              sha: 'a'.repeat(40),
            });
          case 'push':
            return Response.json({ commit: 'c'.repeat(40) });
          case 'createPull':
            if (!retry) {
              retry = true;
              return Response.json({ error: 'unavailable' }, { status: 503 });
            }
            return Response.json({ number: 19, title: request.title, url });
          case 'disconnect':
            window.setInterval = schedule;
            window.fetch = send;
            window.workspaceDisconnected = true;
            return Response.json({});
          default:
            throw new Error('Unexpected GitHub action ' + request.action);
        }
      };
    },
    { guide, api, url }
  );
  const requests = () => page.evaluate(() => window.workspaceRequests);
  const writes = async () =>
    (await requests()).filter(({ action }) =>
      ['push', 'commit', 'createPull'].includes(action)
    );
  const button = (name) => page.getByRole('button', { name, exact: true });
  const dialog = page.locator('dialog[open]');
  const editor = page.locator('.ProseMirror');
  const tree = page.getByRole('tree', { name: 'Repository files' });
  const search = page.getByLabel('Search files', { exact: true });
  async function open(path, heading) {
    await search.fill(path);
    await tree.getByTitle(path, { exact: true }).click();
    await editor.getByRole('heading', { name: heading }).waitFor();
  }
  async function append(text) {
    await editor.locator('p').first().click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(' ' + text);
    await editor.getByText(text, { exact: false }).waitFor();
  }

  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await button('Connect GitHub').click();
  await dialog.getByRole('button', { name: 'Import repository' }).click();
  await page.getByRole('radio', { name: 'example/mono' }).check();
  await dialog.getByRole('button', { name: 'Import repository' }).click();
  await search.fill('chapter-');
  await tree.locator('[aria-setsize="2000"]').first().waitFor();
  assert.ok((await tree.getByRole('treeitem').count()) < 200);
  await search.press('ArrowDown');
  await page.keyboard.press('End');
  await tree.locator('[aria-posinset="2000"]:focus').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(), '');
  assert.ok(!(await requests()).some((r) => r.action === 'read'));

  await open(guide, 'Getting started');
  await append('Check your version.');
  await open(api, 'API guide');
  await append('Copy the sample.');
  await open(guide, 'Getting started');
  await editor.getByText(/Check your version/).waitFor();
  await page
    .locator('.save-state')
    .filter({ hasText: 'Saved locally' })
    .waitFor();
  assert.deepEqual(
    (await requests()).filter((r) => r.action === 'read').map((r) => r.path),
    [guide, api]
  );

  await button('Create pull request').click();
  await dialog
    .locator('.github-diff')
    .filter({ hasText: 'Check your version.' })
    .waitFor();
  await dialog
    .locator('.github-diff')
    .filter({ hasText: 'Copy the sample.' })
    .waitFor();
  await button('Cancel').click();
  assert.deepEqual(await writes(), []);
  assert.deepEqual(await page.evaluate(() => window.workspaceSchedules), []);

  const title = 'Clarify setup for the SDK';
  await button('Create pull request').click();
  await dialog.getByLabel('Pull request title').fill(title);
  assert.ok(await dialog.getByLabel('Create as draft').isChecked());
  await button('Push and create').click();
  await dialog.getByText(/Retrying won’t push/).waitFor();
  await dialog.getByRole('button', { name: 'Create pull request' }).click();
  const link = dialog.getByRole('link', { name: 'View on GitHub' });
  assert.equal(await link.getAttribute('href'), url);
  const actions = await writes();
  assert.deepEqual(
    actions.map((r) => r.action),
    ['push', 'createPull', 'createPull']
  );
  const [push, first, retry] = actions;
  assert.equal(push.repo, 'example/mono');
  assert.equal(push.base, 'main');
  assert.match(push.branch, /^docs-writer\/gt-page\/[a-z0-9-]+$/);
  assert.equal(push.files.length, 2);
  const contents = Object.fromEntries(push.files.map((f) => [f.path, f.text]));
  assert.match(contents[guide], /Check your version/);
  assert.match(contents[api], /Copy the sample/);
  assert.match(contents[api], /<Example \/>/);
  assert.deepEqual(first, retry);
  assert.equal(retry.repo, push.repo);
  assert.equal(retry.branch, push.branch);
  assert.equal(retry.base, 'main');
  assert.equal(retry.title, title);
  assert.equal(retry.draft, true);
  await button('Done').click();
  await button('Back to Library').click();
  assert.deepEqual(await page.evaluate(() => window.workspaceSchedules), []);
  await button('GitHub Settings').click();
  await button('Open workspace').click();
  await button('Back to Library').click();
  await button('GitHub Settings').click();
  await button('Disconnect GitHub').click();
  await page.waitForFunction(() => window.workspaceDisconnected);
  await button('Connect GitHub').waitFor();
}

import assert from 'node:assert/strict';

// Exercise the account UI without opening a browser, writing to the
// clipboard or editing a real repository. Host transports have separate tests.
export async function checkGitHub(page) {
  await page.evaluate(() => {
    // Keep the real scheduler and let this test also fire a five-minute tick
    // on demand. Tracking cancellation catches a timer left running on a PR.
    const timers = new Map();
    const schedule = window.setInterval;
    const cancel = window.clearInterval;
    window.setInterval = (fn, delay, ...args) => {
      const id = schedule(fn, delay, ...args);
      if (delay >= 60_000) timers.set(id, { delay, fn });
      return id;
    };
    window.clearInterval = (id) => {
      timers.delete(id);
      cancel(id);
    };
    window.syncIntervals = () => [...timers.values()].map((t) => t.delay);
    window.syncTick = () => {
      for (const { fn } of timers.values()) fn();
    };

    const send = window.fetch;
    const writes = (window.mockCommits = []);
    const device = (window.mockGitHubDevice = {
      starts: 0,
      approved: false,
      cancelled: false,
    });
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text) {
          if (!device.allowCopy) throw new Error('Clipboard unavailable');
          device.copied = text;
        },
      },
    });
    const main = {
      'docs/manual.md': '# Private draft\n\nFirst version.\n',
      'README.mdx': '# Overview\n\nWelcome.\n',
    };
    const pull = {
      repo: 'example/manual',
      branch: 'review/topic',
      title: 'Update the manual',
      files: ['docs/manual.md'],
    };
    const branches = new Map([
      ['main', main],
      [pull.branch, { 'docs/manual.md': '# PR draft\n\nReview copy.\n' }],
    ]);
    window.remoteEdit = (branch) => {
      branches.get(branch)['README.mdx'] =
        '# Overview\n\nNew text from a collaborator.\n';
    };
    const missing = () => Response.json({ error: 'missing' }, { status: 404 });
    window.fetch = async (url, options) => {
      if (url !== '/github') return send(url, options);
      const request = JSON.parse(options.body);
      const files = branches.get(request.branch);
      switch (request.action) {
        case 'start':
          device.starts++;
          if (device.starts === 2)
            return Response.json({ error: 'setup' }, { status: 503 });
          return Response.json({ code: 'ABCD-EFGH', interval: 0.1 });
        case 'poll':
          return Response.json(device.approved ? { login: 'test-writer' } : {});
        case 'repos':
          if (!device.installed)
            return Response.json({ repos: [], more: false, canInstall: true });
          return Response.json({
            repos: [{ name: 'example/manual', branch: 'main', private: true }],
            more: false,
          });
        case 'branches':
          return Response.json({ branches: [...branches.keys()], more: false });
        case 'branch':
          return files ? Response.json({ sha: 'c'.repeat(40) }) : missing();
        case 'pull':
          return request.repo === pull.repo && request.number === 17
            ? Response.json(pull)
            : missing();
        case 'files':
          return files
            ? Response.json({ files: Object.keys(files) })
            : missing();
        case 'read':
          if (files?.[request.path] === undefined) return missing();
          return Response.json({
            text: files[request.path],
            sha: (files === main ? 'a' : 'b').repeat(40),
          });
        case 'push': {
          writes.push(request);
          const next = { ...branches.get(request.base ?? request.branch) };
          for (const file of request.files) next[file.path] = file.text;
          branches.set(request.branch, next);
          return Response.json({ commit: 'c'.repeat(40) });
        }
        case 'commit':
          writes.push(request);
          return Response.json({ commit: 'c'.repeat(40), sha: 'b'.repeat(40) });
        case 'disconnect':
          if (!device.approved) {
            device.cancelled = true;
            return Response.json({});
          }
          if (clipboard)
            Object.defineProperty(navigator, 'clipboard', clipboard);
          else delete navigator.clipboard;
          window.githubDisconnected = true;
          window.fetch = send;
          return Response.json({});
        default:
          throw new Error('Unexpected GitHub request');
      }
    };
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const radio = (name) => page.getByRole('radio', { name });
  const editor = page.locator('.ProseMirror');
  const writes = () => page.evaluate(() => window.mockCommits);
  async function edit(path, heading, text) {
    await radio(path).check();
    await button('Open file').click();
    await editor.getByRole('heading', { name: heading }).waitFor();
    await editor.locator('p').first().click();
    await page.keyboard.press('End');
    await page.keyboard.insertText(text);
    await editor.getByText(text.trim(), { exact: false }).waitFor();
  }
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  await button('Connect GitHub').click();
  const feedback = page.locator('.connection-feedback');
  const code = feedback.getByText('ABCD-EFGH');
  await code.waitFor();
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.evaluate(() => window.mockGitHubDevice.starts), 1);
  assert.equal(
    await feedback.getByRole('link').getAttribute('href'),
    'https://github.com/login/device'
  );
  assert.doesNotMatch(await feedback.innerText(), /CLI|gh auth/);
  assert.equal(
    await page.evaluate(() => window.mockGitHubDevice.copied),
    undefined
  );
  const copy = button('Copy GitHub sign-in code');
  await copy.click();
  await feedback.getByText(/copy it manually/).waitFor();
  await page.evaluate(() => {
    window.mockGitHubDevice.allowCopy = true;
  });
  await copy.press('Enter');
  await button('GitHub sign-in code copied').waitFor();
  assert.equal(
    await page.evaluate(() => window.mockGitHubDevice.copied),
    'ABCD-EFGH'
  );
  await feedback.getByRole('button', { name: 'Cancel' }).click();
  await page.waitForFunction(() => window.mockGitHubDevice.cancelled);
  await code.waitFor({ state: 'detached' });
  await button('Connect GitHub').press('Enter');
  await feedback.getByText(/GitHub App client ID/).waitFor();
  assert.doesNotMatch(await feedback.innerText(), /CLI|gh auth/);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await button('Try again').press('Enter');
  await code.waitFor();
  assert.equal(await page.evaluate(() => window.mockGitHubDevice.starts), 3);
  await editor.focus();
  assert.ok(await editor.evaluate((node) => node === document.activeElement));
  await page.evaluate(() => {
    window.mockGitHubDevice.approved = true;
  });
  const install = page.getByRole('link', {
    name: 'Choose repositories on GitHub',
  });
  await install.waitFor();
  assert.equal(
    await install.getAttribute('href'),
    'https://github.com/apps/gt-page/installations/new'
  );
  await button('Refresh repositories').press('Enter');
  await button('Refresh repositories').waitFor();
  await install.click();
  await page.evaluate(() => {
    window.mockGitHubDevice.installed = true;
    window.dispatchEvent(new Event('focus'));
  });
  await radio('example/manual').check();
  await code.waitFor({ state: 'detached' });
  await button('Choose repository').click();
  assert.ok(await radio('New writing branch').isChecked());
  assert.ok(await radio('Every 5 minutes').isChecked());
  await button('Save settings').click();
  await edit('docs/manual.md', 'Private draft', ' Second version.');
  const settings = button('GitHub Settings');
  await settings.press('Enter');
  await page.getByRole('dialog', { name: 'GitHub Settings' }).waitFor();
  assert.ok(
    await button('Open from GitHub').evaluate((el) => el.matches(':focus'))
  );
  await page.keyboard.press('Escape');
  assert.ok(await settings.evaluate((el) => el.matches(':focus')));
  await settings.press('Enter');
  await button('Open from GitHub').waitFor();
  assert.ok(
    await button('Open from GitHub').evaluate((el) => el.matches(':focus'))
  );
  await page.keyboard.press('Enter');
  await edit('README.mdx', 'Overview', ' Get started.');
  await settings.click();
  await button('Review and push').click();
  await page
    .locator('.github-diff')
    .filter({ hasText: 'Second version.' })
    .waitFor({ state: 'attached' });
  assert.deepEqual(await writes(), []);
  await button('Push changes').click();
  await page.getByText('Changes pushed', { exact: true }).waitFor();
  const commits = await writes();
  assert.equal(commits.length, 1);
  const first = commits[0];
  assert.equal(first.action, 'push');
  assert.equal(first.login, 'test-writer');
  assert.equal(first.repo, 'example/manual');
  assert.equal(first.base, 'main');
  assert.match(first.branch, /^test-writer\/gt-page\/[a-z0-9-]+$/);
  assert.equal(first.files.length, 2);
  assert.ok(first.files.every((file) => file.sha === 'a'.repeat(40)));
  const byPath = Object.fromEntries(first.files.map((f) => [f.path, f.text]));
  assert.match(byPath['docs/manual.md'], /Second version\./);
  assert.match(byPath['README.mdx'], /Get started\./);
  await button('Done').click();
  const status = page.locator('.save-state.local-state');
  await status.filter({ hasText: 'Saved to GitHub' }).waitFor();

  // Later edits go to the same target, without creating another branch or
  // including clean files, private local drafts or public URL imports.
  await editor.locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' More notes.');
  await editor.getByText(/More notes\./).waitFor();
  await status.filter({ hasText: 'Waiting to push' }).waitFor();
  assert.deepEqual(
    await page.evaluate(() => window.syncIntervals()),
    [300_000]
  );
  await page.evaluate(() => window.syncTick());
  await page.waitForFunction(() => window.mockCommits.length === 2);
  const second = (await writes())[1];
  assert.equal(second.branch, first.branch);
  assert.equal(second.base, undefined);
  assert.equal(second.files.length, 1);
  assert.equal(second.files[0].path, 'README.mdx');
  assert.equal(second.files[0].sha, 'b'.repeat(40));
  assert.match(second.files[0].text, /More notes\./);

  // A remote edit blocks the whole push. Retain a copy before switching
  // to the remote version, and never replay an old queued change.
  await page.evaluate((branch) => window.remoteEdit(branch), first.branch);
  await editor.locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' Keep this in the backup.');
  await editor.getByText(/Keep this in the backup/).waitFor();
  await page.evaluate(() => window.syncTick());
  await page
    .getByRole('status', { name: 'GitHub push status' })
    .filter({ hasText: /changed on GitHub/ })
    .waitFor();
  await status.filter({ hasText: 'Push failed · Saved locally' }).waitFor();
  assert.equal((await writes()).length, 2);
  await page.locator('.file-menu > button').click();
  await page.getByText('Refresh from GitHub', { exact: true }).click();
  await button('Keep copy and refresh').click();
  await editor.getByText('New text from a collaborator.').waitFor();
  await page.evaluate(() => window.syncTick());
  assert.equal((await writes()).length, 2);

  await settings.click();
  await button('Repository settings').click();
  assert.equal(
    await radio('Existing branch').evaluate(
      (input) => input === document.activeElement
    ),
    true
  );
  await radio('Pull request').check();
  await page
    .getByLabel('Pull request URL or number')
    .fill('https://github.com/example/manual/pull/17');
  await button('Save settings').click();
  await radio('docs/manual.md').waitFor();
  assert.equal(await radio('README.mdx').count(), 0);
  await edit('docs/manual.md', 'PR draft', ' Local review only.');
  await status.filter({ hasText: 'Saved locally' }).waitFor();
  await page.evaluate(() => window.syncTick());
  assert.deepEqual(await page.evaluate(() => window.syncIntervals()), []);
  assert.equal((await writes()).length, 2);
  await settings.click();
  await button('Disconnect GitHub').click();
  // The Library changes before the async disconnect reaches the transport.
  // Finish the request before the next account installs its own mock.
  await page.waitForFunction(() => window.githubDisconnected);
  await button('Connect GitHub').waitFor();
}

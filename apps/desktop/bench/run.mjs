import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { desktopLauncher, verifyBackground } from '../tests/launch.mjs';
import { summarize } from './metrics.mjs';

const { values } = parseArgs({
  options: {
    target: { type: 'string', default: 'desktop' },
    executable: { type: 'string' },
    runs: { type: 'string', default: '5' },
    check: { type: 'boolean' },
    json: { type: 'boolean' },
  },
});
const runs = Number(values.runs);
assert.ok(
  Number.isSafeInteger(runs) && runs > 0,
  'Use --runs <positive integer>'
);
assert.ok(
  ['desktop', 'web', 'both'].includes(values.target),
  'Use --target desktop|web|both'
);

const desktop = resolve(import.meta.dirname, '..');
const web = resolve(desktop, '../page');
const fromPage = createRequire(join(web, 'package.json'));
const launchElectron =
  values.target === 'web' ? undefined : desktopLauncher(values.executable);
const channel = existsSync(chromium.executablePath()) ? 'chromium' : 'chrome';
const { grade } = fromPage('gt-grader');
const prose = Array.from({ length: 100 }, (_, i) =>
  i % 10 === 0
    ? 'The report was quickly reviewed by the committee. We wrote.'
    : `The team recorded sample ${100000 + i} before the next morning meeting.`
).join(' ');
// The final key completes a new finding. An earlier response must not count.
const edit = ' We revised this paragraph carefully';
const selector = '.ProseMirror[contenteditable=true]';

function expected(text) {
  const { counts, score, issues } = grade(text);
  return {
    words: counts.words.toLocaleString('en-US') + ' words',
    score: String(score),
    issues: String(issues.length),
    adverbs: issues
      .filter(({ type }) => type === 'english.adverb')
      .map(({ range }) => text.slice(range.start, range.end)),
  };
}
const before = expected(prose);
const after = expected(prose + edit);
assert.equal(after.adverbs.at(-1), 'carefully');

async function waitForGrade(page, report) {
  const timing = await page.waitForFunction((expected) => {
    const read = (query) => document.querySelector(query)?.textContent;
    const marks = document.querySelectorAll(
      '.ProseMirror [class~="gt-english.adverb"]'
    );
    const ready =
      read('.word-count') === expected.words &&
      read('.grade-compact') === expected.score &&
      read('.writing .tally') === expected.issues &&
      marks.length === expected.adverbs.length &&
      expected.adverbs.every((word, i) => marks[i].textContent === word);
    if (ready)
      return { ms: window.bench && performance.now() - window.bench.last };
  }, report);
  return (await timing.jsonValue()).ms;
}

async function exercise(page) {
  const editor = page.locator(selector);
  assert.equal(
    await editor.textContent(),
    '',
    'A fresh profile must start on a blank page'
  );
  await editor.focus();
  // Time inside the renderer so Playwright round trips and key pacing are
  // excluded. A task after the next animation frame approximates presentation.
  await editor.evaluate((node) => {
    const probe = (window.bench = { keys: [] });
    node.addEventListener(
      'keydown',
      () => {
        probe.down = performance.now();
      },
      true
    );
    node.addEventListener(
      'beforeinput',
      () => {
        probe.last = performance.now();
      },
      true
    );
    node.addEventListener(
      'input',
      () => {
        const start = probe.down;
        if (start === undefined) return;
        probe.down = undefined;
        requestAnimationFrame(() =>
          setTimeout(() => {
            probe.keys.push(performance.now() - start);
          }, 0)
        );
      },
      true
    );
  });
  await page.keyboard.insertText(prose);
  const initialGrade = await waitForGrade(page, before);
  await page.keyboard.type(edit, { delay: 20 });
  const regrade = await waitForGrade(page, after);
  const typing = await page.evaluate(() => window.bench.keys);
  assert.equal(
    typing.length,
    edit.length,
    'Expected one frame timing per keystroke'
  );
  assert.equal(await editor.textContent(), prose + edit);
  return { initialGrade, regrade, typing };
}

async function verifyWorkspace(page, desktop) {
  assert.ok(
    page
      .workers()
      .some((worker) => /\/assets\/worker-[\w-]+\.js$/.test(worker.url())),
    'The live grading worker failed to start'
  );
  assert.equal(await page.locator('.identity').textContent(), 'gt.page');
  if (!(await page.locator('.library').count()))
    await page.locator('.library-toggle').click();
  assert.equal(
    await page.getByRole('button', { name: 'Connect Google Docs' }).count(),
    1
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect ChatGPT' }).count(),
    desktop ? 1 : 0
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect GitHub' }).count(),
    desktop ? 1 : 0
  );
  assert.equal(
    await page.getByRole('button', { name: 'Connect Pangram' }).count(),
    desktop ? 1 : 0
  );
  const download = page.locator('.library .download-page');
  assert.equal(await download.count(), desktop ? 0 : 1);
  if (!desktop) {
    const os = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
    assert.equal(
      await download.locator('span').innerText(),
      'Download for ' + os[process.platform]
    );
  }
  assert.ok(
    await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .every(
          ({ name }) =>
            !/^https?:/.test(name) || new URL(name).origin === location.origin
        )
    ),
    'Editing loaded an external resource'
  );
}

const versions = {};
async function launch(profile, url, reopen) {
  const start = performance.now();
  const app = url
    ? await chromium.launchPersistentContext(profile, {
        channel,
        headless: true,
        viewport: { width: 1280, height: 800 },
      })
    : await launchElectron(profile);
  try {
    const page = url ? app.pages()[0] : await app.firstWindow();
    page.setDefaultTimeout(15000);
    if (url) await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction((query) => {
      const editor = document.querySelector(query);
      return editor?.isContentEditable && editor.offsetHeight > 0;
    }, selector);
    const elapsed = performance.now() - start;
    if (url) versions[channel] = app.browser().version();
    else versions.electron = await verifyBackground(app, profile);
    if (reopen) {
      assert.equal(
        await page.locator(selector).textContent(),
        prose + edit,
        'Draft did not survive a restart'
      );
      await waitForGrade(page, after);
      return { reopen: elapsed };
    }
    const measurements = await exercise(page);
    await verifyWorkspace(page, !url);
    return { coldStart: elapsed, ...measurements };
  } finally {
    await app.close();
  }
}

async function benchmark(target) {
  const trials = [];
  let server;
  const cwd = process.cwd();
  try {
    if (target === 'web') {
      // TanStack resolves the built SSR entry against the process directory.
      process.chdir(web);
      server = await fromPage('vite').preview({
        preview: { host: '127.0.0.1', port: 0 },
        logLevel: 'error',
      });
      assert.ok(server.resolvedUrls.local[0], 'Web preview failed to start');
    }
    const url = server?.resolvedUrls.local[0];
    for (let i = 0; i < runs; i++) {
      const profile = await mkdtemp(join(tmpdir(), 'gt-page-bench-'));
      try {
        const first = await launch(profile, url, false);
        const second = await launch(profile, url, true);
        trials.push({ ...first, ...second });
      } finally {
        await rm(profile, { force: true, recursive: true, maxRetries: 3 });
      }
    }
  } finally {
    await server?.close();
    process.chdir(cwd);
  }
  return summarize(trials).map((row) => ({ target, ...row }));
}

const targets = values.target === 'both' ? ['desktop', 'web'] : [values.target];
const results = [];
for (const target of targets) results.push(...(await benchmark(target)));
const environment = {
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0]?.model,
  node: process.version,
  versions,
  packaged: !!values.executable,
  runs,
  unit: 'ms',
};
if (values.json) console.log(JSON.stringify({ environment, results }, null, 2));
else {
  console.log(environment);
  console.table(results);
}
if (values.check && results.some(({ exceeded }) => exceeded))
  process.exitCode = 1;

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from 'node:process';
import test, { type TestContext } from 'node:test';
import {
  availableDownloads,
  download,
} from '../src/library/download.server.ts';
import {
  browserDownload,
  detectDownload,
  downloadFiles,
  downloadHref,
} from '../src/library/downloads.ts';

const localhost = 'http://localhost:9464';
const site = 'https://gt.page';
const assets = 'https://downloads.gt.page/';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const linux = 'Mozilla/5.0 (X11; Linux x86_64)';
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const builds = [
  ['macos', 'GT_PAGE_MACOS_DOWNLOAD_URL', mac],
  ['windows', 'GT_PAGE_WINDOWS_DOWNLOAD_URL', windows],
  ['linux-x64', 'GT_PAGE_LINUX_X64_DOWNLOAD_URL', linux],
  ['linux-arm64', 'GT_PAGE_LINUX_ARM64_DOWNLOAD_URL', 'X11; Linux aarch64'],
  [
    'linux-x64-deb',
    'GT_PAGE_LINUX_X64_DEB_DOWNLOAD_URL',
    'Ubuntu; Linux x86_64',
  ],
  [
    'linux-arm64-deb',
    'GT_PAGE_LINUX_ARM64_DEB_DOWNLOAD_URL',
    'Debian; Linux arm64',
  ],
] as const;

function isolate(t: TestContext) {
  for (const [, key] of builds) {
    const original = env[key];
    delete env[key];
    t.after(() => {
      if (original === undefined) delete env[key];
      else env[key] = original;
    });
  }
}

async function location(request: Request) {
  const response = await download(request);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return response.headers.get('location');
}

test('desktop browsers get their own builds, mobile and unknown devices get a choice', () => {
  for (const [target, , userAgent] of builds)
    assert.equal(detectDownload({ userAgent }), target);
  for (const userAgent of [
    'iPhone; CPU iPhone OS 19 like Mac OS X',
    'iPad; CPU OS 17 like Mac OS X',
    'Linux; Android 16',
    'X11; CrOS x86_64',
    'Linux armv7l',
    'Linux i686',
    'unknown',
  ])
    assert.equal(detectDownload({ userAgent }), undefined);
  assert.equal(
    detectDownload({ userAgent: mac, maxTouchPoints: 5 }),
    undefined
  );
  assert.equal(downloadHref(), '/downloads');
});

test('Linux uses CPU hints when available and tolerates browsers denying access', async () => {
  const device = {
    userAgent: linux,
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
  };
  const hints = { platform: 'Linux', mobile: false };
  assert.equal(
    await browserDownload({
      ...device,
      userAgentData: {
        ...hints,
        async getHighEntropyValues() {
          return { architecture: 'arm', bitness: '64' };
        },
      },
    }),
    'linux-arm64'
  );
  assert.equal(
    await browserDownload({
      ...device,
      userAgentData: {
        ...hints,
        async getHighEntropyValues() {
          throw new Error('Denied');
        },
      },
    }),
    'linux-x64'
  );
  assert.equal(
    await browserDownload({
      ...device,
      userAgentData: { ...hints, mobile: true },
    }),
    undefined
  );
});

test('local downloads stream only completed regular files to loopback clients', async (t) => {
  isolate(t);
  const root = await mkdtemp(join(tmpdir(), 'gt-download-'));
  const cwd = process.cwd();
  t.after(async () => {
    process.chdir(cwd);
    await rm(root, { recursive: true, force: true });
  });
  const page = join(root, 'page');
  const dir = join(root, 'desktop/dist/downloads');
  await mkdir(dir, { recursive: true });
  await mkdir(page);
  process.chdir(page);

  const url = localhost + downloadHref('macos');
  const request = new Request(url + '&file=other&url=https://example.org');
  const file = join(dir, downloadFiles.macos);
  await writeFile(file + '.partial', 'other');
  assert.equal(await location(request), '/downloads');
  if (process.platform !== 'win32') {
    await symlink(file + '.partial', file);
    assert.equal(await location(request), '/downloads');
    await rm(file);
  }
  await writeFile(file, '');
  assert.deepEqual(await availableDownloads(request), []);
  for (const [target] of builds) {
    const filename = downloadFiles[target];
    await writeFile(join(dir, filename), 'data');
    const href = localhost + downloadHref(target);
    const head = await download(new Request(href, { method: 'HEAD' }));
    assert.equal(head.body, null);
    assert.equal(head.headers.get('content-length'), '4');
    const result = await download(
      target === 'macos' ? request : new Request(href)
    );
    assert.equal(result.status, 200);
    assert.equal(
      result.headers.get('content-disposition'),
      `attachment; filename="${filename}"`
    );
    if (target === 'macos')
      assert.equal(result.headers.get('content-type'), 'application/zip');
    assert.equal(await result.text(), 'data');
    assert.equal(
      await location(new Request(site + downloadHref(target))),
      '/downloads'
    );
  }
  assert.deepEqual(
    await availableDownloads(request),
    Object.keys(downloadFiles)
  );
  assert.equal(
    await location(
      new Request(url, { headers: { 'x-forwarded-for': '203.0.113.1' } })
    ),
    '/downloads'
  );
});

test('explicit and automatic downloads route to the matching configured asset only', async (t) => {
  isolate(t);
  for (const [target, key, userAgent] of builds) {
    const release = assets + downloadFiles[target];
    env[key] = release;
    assert.equal(
      await location(
        new Request(site + '/download', {
          headers: { 'user-agent': userAgent },
        })
      ),
      release
    );
    assert.equal(
      await location(
        new Request(site + downloadHref(target), {
          headers: { 'user-agent': mac },
        })
      ),
      release
    );
  }
  const request = new Request(site + '/download');
  assert.deepEqual(
    await availableDownloads(request),
    Object.keys(downloadFiles)
  );
  for (const query of [
    '',
    '?platform=__proto__',
    '?platform=constructor',
    '?platform=../../app.exe',
    '?platform=other',
  ])
    assert.equal(
      await location(new Request(request.url + query)),
      '/downloads'
    );
  env.GT_PAGE_WINDOWS_DOWNLOAD_URL = assets + 'wrong.zip';
  env.GT_PAGE_LINUX_X64_DOWNLOAD_URL = assets + 'wrong.deb';
  env.GT_PAGE_LINUX_ARM64_DEB_DOWNLOAD_URL = assets + 'wrong.AppImage';
  assert.deepEqual(await availableDownloads(request), [
    'macos',
    'linux-arm64',
    'linux-x64-deb',
  ]);
});

test('production downloads accept only trusted HTTPS release assets', async (t) => {
  isolate(t);
  const request = new Request(
    site + downloadHref('macos') + '&url=https://example.org/other.dmg'
  );
  const repo = 'https://github.com/generaltranslation/gt.page/releases/';
  for (const release of [
    'https://downloads.gt.page/GT-Page.dmg',
    'https://gt.page/apps/GT-Page.zip',
    repo + 'latest/download/app.zip',
    repo + 'download/v1.0/app.zip',
  ]) {
    env.GT_PAGE_MACOS_DOWNLOAD_URL = release;
    assert.equal(await location(request), release);
  }
  for (const release of [
    '',
    '/etc/passwd',
    'http://gt.page/app.zip',
    'https://gt.page.example.org/app.zip',
    'https://github.com/elsewhere/gt.page/releases/latest/download/app.zip',
    'https://name@downloads.gt.page/app.zip',
    'https://gt.page/download',
    'https://gt.page/app.exe',
    'https://gt.page/app.zip?next=other',
  ]) {
    env.GT_PAGE_MACOS_DOWNLOAD_URL = release;
    assert.equal(await location(request), '/downloads');
  }
});

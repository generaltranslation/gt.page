import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env } from 'node:process';
import test, { type TestContext } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import {
  availableDownloads,
  download,
  updateAsset,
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

test('the download page shows installation guidance once per available format', async () => {
  const {
    module: { Downloads },
  } = await runnerImport<typeof import('../src/workspace/Downloads.tsx')>(
    './src/workspace/Downloads.tsx',
    { configFile: false }
  );
  const html = renderToStaticMarkup(
    createElement(Downloads, {
      available: ['macos', 'linux-x64-deb', 'linux-arm64-deb'],
    })
  );
  assert.match(
    html,
    /Disk image \(\.dmg\).*drag the GT Page icon into Applications/
  );
  assert.match(html, /x64 \.deb.*ARM64 \.deb/);
  assert.equal(html.match(/software installer/g)?.length, 1);
  assert.doesNotMatch(html, /Windows|\.exe|AppImage/);
});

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
    if (target === 'macos') {
      assert.equal(filename, 'GT-Page-macOS.dmg');
      assert.equal(
        result.headers.get('content-type'),
        'application/x-apple-diskimage'
      );
    }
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
    'https://gt.page/apps/GT-Page.dmg',
    repo + 'latest/download/app.dmg',
    repo + 'download/v1.0/app.dmg',
  ]) {
    env.GT_PAGE_MACOS_DOWNLOAD_URL = release;
    assert.equal(await location(request), release);
  }
  for (const release of [
    '',
    '/etc/passwd',
    'http://gt.page/app.dmg',
    'https://gt.page.example.org/app.dmg',
    'https://github.com/elsewhere/gt.page/releases/latest/download/app.dmg',
    'https://name@downloads.gt.page/app.dmg',
    'https://gt.page/download',
    'https://gt.page/app.exe',
    'https://gt.page/app.zip',
    'https://gt.page/app.dmg?next=other',
  ]) {
    env.GT_PAGE_MACOS_DOWNLOAD_URL = release;
    assert.equal(await location(request), '/downloads');
  }
});

test('desktop update indexes follow configured installers without exposing local files', (t) => {
  isolate(t);
  const repo =
    'https://github.com/generaltranslation/gt.page/releases/download/desktop-1.2.3/';
  const check = (name: string, location: string) => {
    const response = updateAsset(name);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), location);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  };
  assert.equal(updateAsset('latest-mac.yml').status, 404);
  env.GT_PAGE_MACOS_DOWNLOAD_URL = repo + 'GT-Page-macOS.dmg';
  env.GT_PAGE_WINDOWS_DOWNLOAD_URL = assets + 'installer.exe';
  env.GT_PAGE_LINUX_X64_DEB_DOWNLOAD_URL = repo + 'GT-Page-Linux-x64.deb';
  env.GT_PAGE_LINUX_ARM64_DOWNLOAD_URL =
    assets + 'GT-Page-Linux-arm64.AppImage';
  check('latest-mac.yml', repo + 'latest-mac.yml');
  check('GT-Page-macOS-universal.zip', repo + 'GT-Page-macOS-universal.zip');
  check('latest.yml', assets + 'latest.yml');
  check('GT-Page-Windows.exe', assets + 'installer.exe');
  check('latest-linux.yml', repo + 'latest-linux.yml');
  check('GT-Page-Linux-x64.deb', repo + 'GT-Page-Linux-x64.deb');
  check('latest-linux-arm64.yml', assets + 'latest-linux-arm64.yml');
  check(
    'GT-Page-Linux-arm64.AppImage',
    assets + 'GT-Page-Linux-arm64.AppImage'
  );
  env.GT_PAGE_WINDOWS_DOWNLOAD_URL = 'https://example.org/setup.exe';
  for (const name of [
    'latest.yml',
    'GT-Page-Windows.exe',
    'GT-Page-Linux-x64.AppImage',
    '../latest-mac.yml',
    'GT-Page-macOS.dmg',
    'https://example.org/other.zip',
    '__proto__',
  ]) {
    assert.equal(updateAsset(name).status, 404);
  }
});

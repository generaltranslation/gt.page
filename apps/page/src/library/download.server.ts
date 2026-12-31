import { constants, lstat, open } from 'node:fs/promises';
import { env } from 'node:process';
import {
  detectDownload,
  downloadFiles,
  installerFormat,
  type Download,
} from './downloads.ts';
import { updateFile, updateIndexes, updateTargets } from './updateFiles.ts';

const releases = {
  macos: 'GT_PAGE_MACOS_DOWNLOAD_URL',
  windows: 'GT_PAGE_WINDOWS_DOWNLOAD_URL',
  'linux-x64': 'GT_PAGE_LINUX_X64_DOWNLOAD_URL',
  'linux-arm64': 'GT_PAGE_LINUX_ARM64_DOWNLOAD_URL',
  'linux-x64-deb': 'GT_PAGE_LINUX_X64_DEB_DOWNLOAD_URL',
  'linux-arm64-deb': 'GT_PAGE_LINUX_ARM64_DEB_DOWNLOAD_URL',
} satisfies Record<Download, string>;

function isDownload(value: string): value is Download {
  return Object.hasOwn(downloadFiles, value);
}

const installers = {
  macos: { extension: /\.dmg$/i, type: 'application/x-apple-diskimage' },
  windows: { extension: /\.exe$/i, type: 'application/octet-stream' },
  deb: { extension: /\.deb$/i, type: 'application/vnd.debian.binary-package' },
  appImage: { extension: /\.AppImage$/i, type: 'application/octet-stream' },
};

function releaseUrl(target: Download, value: string) {
  const url = URL.parse(value);
  const { extension } = installers[installerFormat(target)];
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !extension.test(url.pathname)
  )
    return;
  if (
    url.hostname === 'gt.page' ||
    url.hostname === 'downloads.gt.page' ||
    (url.hostname === 'github.com' &&
      /^\/generaltranslation\/gt\.page\/releases\/(?:download\/[^/]+|latest\/download)\/[^/]+$/.test(
        url.pathname
      ))
  )
    return url.href;
}

// Only the developer's loopback server may serve local builds. A request
// selects a known target, never a filesystem path or redirect destination.
async function source(request: Request, target: Download) {
  const value = env[releases[target]];
  if (value) {
    const url = releaseUrl(target, value);
    return url ? { url } : undefined;
  }
  const { hostname } = new URL(request.url);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(hostname) ||
    request.headers.has('forwarded') ||
    request.headers.has('x-forwarded-host') ||
    request.headers.has('x-forwarded-for')
  )
    return;
  const path = '../desktop/dist/downloads/' + downloadFiles[target];
  const stat = await lstat(path).catch(() => undefined);
  if (stat?.isFile() && stat.size) return { path, stat };
}

export async function availableDownloads(request: Request) {
  const targets = Object.keys(downloadFiles).filter(isDownload);
  const available = await Promise.all(
    targets.map((target) => source(request, target))
  );
  return targets.filter((_, index) => available[index]);
}

function redirect(location: string) {
  return new Response(null, {
    status: 302,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
}

// The desktop feed follows the same release as the website. Accept only
// known asset names, never a client-supplied URL or a local development file.
export function updateAsset(name: string) {
  for (const target of updateTargets) {
    if (name !== updateIndexes[target] && name !== updateFile(target)) continue;
    const value = env[releases[target]];
    const url = value && releaseUrl(target, value);
    if (url) {
      // The index and the signed Mac ZIP sit beside the web installer.
      const asset =
        name === downloadFiles[target] ? url : new URL(name, url).href;
      return redirect(asset);
    }
  }
  return new Response(null, {
    status: 404,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function download(request: Request) {
  const { searchParams } = new URL(request.url);
  const target =
    searchParams.get('platform') ??
    detectDownload({
      userAgent: request.headers.get('user-agent') ?? '',
    });
  if (!target || !isDownload(target)) return redirect('/downloads');
  const asset = await source(request, target);
  if (!asset) return redirect('/downloads');
  if (asset.url !== undefined) return redirect(asset.url);

  const file = await open(
    asset.path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  ).catch(() => undefined);
  if (!file) return redirect('/downloads');

  let streaming = false;
  try {
    // O_NOFOLLOW isn't available on Windows. Match the opened file with
    // the regular file we inspected before opening it.
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      !stat.size ||
      stat.dev !== asset.stat.dev ||
      stat.ino !== asset.stat.ino
    )
      return redirect('/downloads');
    const body =
      request.method === 'HEAD'
        ? null
        : (file.readableWebStream({
            autoClose: true,
          }) as ReadableStream<Uint8Array>);
    const filename = downloadFiles[target];
    const response = new Response(body, {
      headers: {
        'Content-Type': installers[installerFormat(target)].type,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(stat.size),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
    streaming = body !== null;
    return response;
  } finally {
    if (!streaming) await file.close();
  }
}

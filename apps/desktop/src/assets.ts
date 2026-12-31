import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { appOrigin } from '../../page/src/library/platform.ts';

const types: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

const base =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; font-src 'self'; ";
const policies: Record<string, string> = {
  'index.html':
    base +
    "script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
    "worker-src 'self'; frame-src 'self'; media-src https:; img-src 'self' data: https://googleusercontent.com https://*.googleusercontent.com; " +
    "connect-src 'self' https:",
  // Only the opaque, sandboxed custom editor evaluates saved code. Its own
  // meta policy limits scripts, fonts, images, workers and network access.
  'preview.html': 'sandbox allow-scripts; frame-ancestors ' + appOrigin,
  'google.html':
    base.replace("form-action 'none'", "form-action 'self'") +
    "script-src 'self' https://accounts.google.com https://apis.google.com https://www.gstatic.com; " +
    "connect-src 'self' https://accounts.google.com https://*.googleapis.com; " +
    'frame-src https://accounts.google.com https://docs.google.com https://drive.google.com https://*.googleapis.com; ' +
    "style-src 'self' 'unsafe-inline' https://accounts.google.com https://www.gstatic.com; " +
    "img-src 'self' data: https://*.google.com https://*.gstatic.com",
};

// Only serve Vite output and the few named public assets. Never resolve an
// arbitrary URL or a filesystem path from a document, plugin or browser.
export function assetName(url: URL, browser: boolean) {
  const { pathname } = url;
  if (browser) {
    if (
      [
        '/google.html',
        '/connection.css',
        '/connection-art.js',
        '/rosetta.jpg',
      ].includes(pathname)
    )
      return pathname.slice(1);
  } else {
    if (pathname === '/') return 'index.html';
    if (
      ['/landscape.svg', '/preview.html', '/vendor.js', '/celsus.png'].includes(
        pathname
      )
    )
      return pathname.slice(1);
  }
  if (
    pathname === '/gt-logo.svg' ||
    /^\/(?:assets\/[\w.-]+\.(?:js|css|wasm)|fonts\/[\w.-]+\.woff2)$/.test(
      pathname
    )
  )
    return pathname.slice(1);
}

export function failure(status = 403) {
  return new Response(null, { status });
}

export async function asset(directory: string, url: URL, browser = false) {
  const file = assetName(url, browser);
  if (!file) return failure(404);
  const headers = new Headers({
    'Content-Type': types[extname(file)]!,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  if (file.endsWith('.woff2')) headers.set('Access-Control-Allow-Origin', '*');
  if (file === 'google.html') {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  }
  if (policies[file]) {
    headers.set('Content-Security-Policy', policies[file]);
    headers.set('Cache-Control', 'no-store');
  }
  try {
    return new Response(await readFile(join(directory, file)), { headers });
  } catch {
    return failure(404);
  }
}

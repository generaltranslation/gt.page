import { asset, failure } from './assets.ts';
import { createLoopback } from './loopback.ts';
import { createChatGPT } from './chatgpt.ts';
import { createPangram } from './pangram.ts';
import type { CredentialStorage } from './secureStorage.ts';
import { createGitHub } from './github.ts';
import { createDevice, gtPageClientId } from './githubDevice.ts';
import { createGoogleBridge } from '../../page/src/library/googleBridge.server.ts';
import { downloadMarkdown } from '../../page/src/library/markdownDownload.server.ts';
import {
  appOrigin,
  companionOrigin,
  returnPath,
} from '../../page/src/library/platform.ts';

type Open = (href: string) => Promise<void>;

export function externalLink(href: string) {
  const url = URL.parse(href);
  return (
    !!url &&
    !url.username &&
    !url.password &&
    ['https:', 'http:', 'mailto:'].includes(url.protocol)
  );
}

// The shared Markdown handler checks the loopback origin. Adapt the request
// in memory without exposing the downloader on the browser listener.
function markdownRequest(request: Request) {
  const headers = {
    host: new URL(companionOrigin).host,
    origin: companionOrigin,
    'content-type': 'application/json',
  };
  const init: RequestInit & { duplex: 'half' } = {
    method: 'POST',
    body: request.body,
    duplex: 'half',
    headers,
    signal: request.signal,
  };
  return new Request(companionOrigin + '/markdown', init);
}

export function createHost(
  directory: string,
  open: Open,
  storage?: CredentialStorage,
  show?: () => void
) {
  const google = createGoogleBridge(open);
  const clientId =
    process.env.GT_PAGE_GITHUB_CLIENT_ID?.trim() || gtPageClientId;
  const github = createGitHub(createDevice(clientId, open));
  async function browser(request: Request) {
    const url = new URL(request.url);
    if (url.origin !== companionOrigin) return failure();
    if (url.pathname === '/google/callback') return google.callback(request);
    if (url.pathname === '/pangram/callback' && pangram)
      return pangram.callback(request);
    if (url.pathname === '/auth/callback' && plan)
      return plan.callback(request);
    if (request.method === 'GET') return asset(directory, url, true);
    if (url.pathname === returnPath) {
      // The page's no-referrer policy makes a form's Origin null. Browsers set
      // this header themselves, so another site can't raise the window.
      if (
        request.method !== 'POST' ||
        request.headers.get('sec-fetch-site') !== 'same-origin'
      )
        return failure();
      show?.();
      return new Response(null, { status: 204 });
    }
    if (url.pathname.startsWith('/google/')) return google.browser(request);
    return failure(404);
  }
  const server = createLoopback(browser);
  const plan = storage && createChatGPT(storage, open, server.start);
  const pangram = storage && createPangram(storage, open, server.start);

  async function handle(request: Request) {
    const url = new URL(request.url);
    if (!url.href.startsWith(appOrigin + '/')) return failure();
    if (request.method === 'GET') return asset(directory, url);
    // Electron strips Origin from same-origin protocol requests. The session
    // also checks the requesting frame before any app POST reaches this route.
    const origin = request.headers.get('origin');
    if (
      request.method !== 'POST' ||
      (origin !== null && origin !== appOrigin) ||
      request.headers.get('content-type') !== 'application/json'
    )
      return failure();
    const path = url.pathname;
    if (path === '/pangram' && pangram) return pangram.handle(request);
    if (path === '/chatgpt' && plan) return plan.handle(request);
    if (path === '/github') return github.handle(request);
    if (path === '/markdown') return downloadMarkdown(markdownRequest(request));
    if (path === '/google/revoke' || path === '/google/cancel')
      return google.app(request);
    if (path === '/google/authorize') {
      await server.start();
      return google.app(request);
    }
    return failure(404);
  }
  function disconnect() {
    pangram?.close();
    plan?.close();
    github.close();
    google.close();
  }
  return {
    disconnect,
    browser,
    handle: (request: Request) => handle(request).catch(() => failure(503)),
    close() {
      disconnect();
      server.close();
    },
  };
}

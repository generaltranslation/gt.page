import { randomBytes } from 'node:crypto';
import { locale } from '../editor/locale.ts';
import { headers } from '../remix/local.server.ts';
import {
  connectionContent,
  connectionResult,
  connectionTitle,
  escapeText,
} from '../workspace/connectionPage.ts';

// Keep the one-use code out of browser history, even if closing is blocked.
// No request data goes into the HTML.
export function connectionCallback(
  provider: 'chatgpt' | 'pangram' | 'google',
  connected: boolean
) {
  const nonce = randomBytes(18).toString('base64');
  const result = connectionResult(provider, connected);
  const html = `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeText(connectionTitle(result.title))}</title>
  <script nonce="${nonce}">history.replaceState(null, "", location.pathname); window.close()</script>
  <link rel="icon" href="/gt-logo.svg">
  <link rel="stylesheet" href="/connection.css">
  <script nonce="${nonce}" src="/connection-art.js" defer></script>
</head>
<body>
  <main class="connection-page">${connectionContent(provider, result)}</main>
</body>
</html>`;
  return new Response(html, {
    headers: {
      ...headers,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy':
        headers['content-security-policy'] +
        `; script-src 'nonce-${nonce}'; style-src 'self'; img-src 'self'; font-src 'self'`,
    },
  });
}

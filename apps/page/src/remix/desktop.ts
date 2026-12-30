import { UserError } from '../editor/locale.ts';
import { desktopErrors } from './errors.ts';
import type { ToolCall } from './toolDefinitions.ts';

export type Pairing = { desktop: 'chatgpt'; channel: string };
export type Launch = { href: string; prompt: string };

export function localDesktop(url: Pick<URL, 'protocol' | 'hostname'>) {
  return (
    url.protocol === 'http:' &&
    (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
  );
}

export function desktopLink(
  origin: string,
  template: string,
  channel?: string
): Launch {
  const url = new URL(origin);
  if (url.protocol !== 'https:' && !localDesktop(url))
    throw new UserError(desktopErrors.site);
  if (channel && !localDesktop(url))
    throw new UserError(desktopErrors.loopback);
  const page = new URL('/', url.origin);
  // Pairing is single use. The owner secret and MCP credential stay out of links.
  if (channel) {
    page.searchParams.set('agent', 'chatgpt');
    page.hash = 'pair=' + channel;
  }
  const prompt = template.replace('{url}', page.href);
  const href =
    'codex://threads/new?prompt=' +
    encodeURIComponent(prompt) +
    '&browserUrl=' +
    encodeURIComponent(page.href);
  return { href, prompt };
}

export function readPairing(url: URL): Pairing | undefined {
  const desktop = url.searchParams.get('agent');
  const channel = new URLSearchParams(url.hash.slice(1)).get('pair');
  if (
    !localDesktop(url) ||
    desktop !== 'chatgpt' ||
    !channel ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      channel
    )
  )
    return;
  return { desktop, channel };
}

// Only the same-origin page on the user's device can redeem this invitation.
// Never persist the grant or pass it to the agent or to an editor frame.
export async function attachDesktop(
  pairing: Pairing,
  signal: AbortSignal
): Promise<ToolCall> {
  const response = await fetch('/auth/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'attach', ...pairing }),
    redirect: 'error',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new UserError(desktopErrors.pairing);
  const { token, expires } = await response.json();
  if (
    typeof token !== 'string' ||
    !/^[0-9a-f]{64}$/.test(token) ||
    !Number.isFinite(expires)
  )
    throw new UserError(desktopErrors.pairing);
  // A closed companion page cannot reuse its invitation. Release the owner
  // immediately so it can reconnect without waiting for the lease to expire.
  const detach = () => {
    void fetch('/auth/tools', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'detach', token }),
      redirect: 'error',
      cache: 'no-store',
      keepalive: true,
    }).catch(() => {});
  };
  if (signal.aborted) detach();
  else signal.addEventListener('abort', detach, { once: true });
  let serial = 0;
  return async (name, args, abort) => {
    const lost = {
      error: desktopErrors.closed,
    };
    if (signal.aborted || abort?.aborted || Date.now() >= expires) return lost;
    const id = ++serial;
    try {
      const rpc = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-11-25',
          authorization: 'Bearer ' + token,
        },
        signal: abort ? AbortSignal.any([abort, signal]) : signal,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
        redirect: 'error',
        cache: 'no-store',
      });
      if (!rpc.ok) return lost;
      const data = await rpc.json();
      const result = data.result;
      const text = result?.content?.[0]?.text;
      if (data.id !== id || typeof text !== 'string') return lost;
      return result.isError ? { error: text } : JSON.parse(text);
    } catch {
      return lost;
    }
  };
}

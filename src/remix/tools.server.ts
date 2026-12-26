import { randomBytes } from 'node:crypto';
import { object } from './edits.ts';
import { body, isLoopback, fromApp, json, error } from './local.server.ts';
import { handleMcp } from './mcp.server.ts';

type Payload = Record<string, unknown>;
type Pending = {
  rpcId: string | number;
  id: string;
  call?: { id: string; name: string; args: Payload };
  finish: (result: Payload) => void;
};
type Share = {
  origin: string;
  owner: string;
  pairing?: { channel: string; until: number };
  expires: number;
  heartbeat: number;
  connected: boolean;
  announced: boolean;
  queue: Pending[];
  wake?: () => void;
  timer: ReturnType<typeof setTimeout>;
};
const lifetime = 30 * 60_000;
const idle = 2 * 60_000;
const pairingWindow = 5 * 60_000;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const secret = () => randomBytes(32).toString('hex');

// Keep bounded, in-flight calls only. An agent token can enqueue a call but
// only the browser holding the separate owner secret can receive or answer it.
export function createToolBridge() {
  const shares = new Map<string, Share>();
  // A closed or consumed handoff must never be rebound to another tab.
  // Remember only the channel IDs for this server process, never the grants.
  const usedChannels = new Set<string>();
  function close(token: string) {
    const share = shares.get(token);
    if (!share) return;
    shares.delete(token);
    clearTimeout(share.timer);
    share.wake?.();
    while (share.queue[0])
      share.queue[0].finish({ error: 'Connection closed.' });
  }
  function get(token: string) {
    const share = shares.get(token);
    if (
      share &&
      (share.expires <= Date.now() ||
        share.heartbeat + idle <= Date.now() ||
        (share.pairing && share.pairing.until <= Date.now()))
    ) {
      close(token);
      return;
    }
    return share;
  }

  function poll(token: string, share: Share, signal: AbortSignal) {
    if (share.wake) return error('This tab already has a pending poll.', 409);
    share.heartbeat = Date.now();
    clearTimeout(share.timer);
    share.timer = setTimeout(
      () => close(token),
      Math.min(idle, share.expires - Date.now())
    );
    share.timer.unref();
    return new Promise<Response>((resolve) => {
      function send() {
        clearTimeout(timer);
        signal.removeEventListener('abort', send);
        share.wake = undefined;
        if (signal.aborted) return resolve(error('Poll stopped.', 408));
        if (get(token) !== share)
          return resolve(error('Connection expired. Connect again.', 410));
        const pending = share.queue[0];
        const call = pending?.call;
        share.announced = share.connected;
        // Hand off the arguments once. Never re-run an edit on a poll retry.
        if (pending) pending.call = undefined;
        resolve(json({ connected: share.connected, call }));
      }
      const timer = setTimeout(send, 20_000);
      signal.addEventListener('abort', send);
      share.wake = send;
      if (share.queue[0]?.call || (share.connected && !share.announced)) send();
    });
  }

  async function manage(request: Request) {
    const url = new URL(request.url);
    if (!isLoopback(request, url, true) || !fromApp(request, url))
      return error('Connect from the local gt.page app at 127.0.0.1.', 403);
    const input = await body(request).catch(() => undefined);
    if (request.signal.aborted) return error('Request stopped.', 408);
    if (!input) return error('Invalid request.');
    let pairing: Share['pairing'];
    if (
      input.action === 'attach' ||
      (input.action === 'share' && ('channel' in input || 'desktop' in input))
    ) {
      const { channel, desktop } = input;
      if (
        Object.keys(input).length !== 3 ||
        desktop !== 'chatgpt' ||
        typeof channel !== 'string' ||
        !uuid.test(channel)
      )
        return error('Invalid desktop pairing.');
      if (input.action === 'attach') {
        for (const [token, share] of shares) {
          const grant = share.pairing;
          if (share.origin !== url.origin || grant?.channel !== channel)
            continue;
          if (grant.until <= Date.now() || get(token) !== share) break;
          // Consume synchronously, before signaling the owner or returning.
          share.pairing = undefined;
          share.connected = true;
          share.wake?.();
          return json({ token, expires: share.expires });
        }
        return error('Pairing unavailable. Connect again.', 410);
      }
      if (usedChannels.has(channel))
        return error('Choose a new pairing channel.', 409);
      if (usedChannels.size >= 65536)
        return error('Restart the local server to pair again.', 429);
      pairing = { channel, until: Date.now() + pairingWindow };
    }
    if (input.action === 'share') {
      if (shares.size >= 16)
        return error('Close an existing connection first.', 429);
      const token = secret();
      const share: Share = {
        origin: url.origin,
        owner: secret(),
        pairing,
        connected: false,
        announced: false,
        queue: [],
        expires: Date.now() + lifetime,
        heartbeat: Date.now(),
        timer: setTimeout(() => close(token), idle),
      };
      share.timer.unref();
      if (pairing) usedChannels.add(pairing.channel);
      shares.set(token, share);
      return json({ token, owner: share.owner, expires: share.expires });
    }
    const token = typeof input.token === 'string' ? input.token : '';
    const share = get(token);
    if (
      input.action === 'detach' &&
      share?.origin === url.origin &&
      share.connected
    ) {
      close(token);
      return json({});
    }
    if (!share || share.origin !== url.origin || share.owner !== input.owner)
      return error('Connection expired. Connect again.', 410);
    if (input.action === 'end') {
      close(token);
      return json({});
    }
    if (input.action === 'poll') return poll(token, share, request.signal);
    if (input.action !== 'result') return error('Unknown action.');
    const first = share.queue[0];
    if (!first || first.call || first.id !== input.id)
      return error('Call no longer pending.', 409);
    if (!object(input.result)) return error('Expected a tool result object.');
    first.finish(input.result);
    return json({});
  }

  async function mcp(request: Request) {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    if (
      !isLoopback(request, url, true) ||
      (origin !== null && origin !== url.origin)
    )
      return error('Local connections only.', 403);
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(
      request.headers.get('authorization') ?? ''
    )?.[1];
    const share = token && get(token);
    if (!token || !share || share.origin !== url.origin)
      return error('Connect from the gt.page Library.', 401);
    const { signal } = request;
    return handleMcp(request, {
      connect() {
        if (get(token) !== share) return false;
        if (!share.connected) {
          share.connected = true;
          // A direct tools/call may also enqueue the first call in this turn.
          queueMicrotask(() => {
            if (!share.announced) share.wake?.();
          });
        }
        return true;
      },
      cancel(rpcId) {
        share.queue
          .find((item) => item.rpcId === rpcId)
          ?.finish({ error: 'Call cancelled.' });
      },
      async call(rpcId, name, args) {
        if (share.queue.some((item) => item.rpcId === rpcId))
          return { error: 'This request is already in progress.' };
        if (share.queue.length >= 8)
          return { error: 'Wait for earlier requests to finish.' };
        const id = secret();
        return new Promise<Payload>((resolve) => {
          const finish = (result: Payload) => {
            clearTimeout(timer);
            signal.removeEventListener('abort', abort);
            const index = share.queue.indexOf(item);
            if (index < 0) return;
            share.queue.splice(index, 1);
            resolve(result);
            if (share.queue[0]?.call) share.wake?.();
          };
          const item = { rpcId, id, call: { id, name, args }, finish };
          const abort = () => finish({ error: 'Call cancelled.' });
          const timer = setTimeout(
            () => finish({ error: 'The gt.page tab did not respond in time.' }),
            60_000
          );
          signal.addEventListener('abort', abort);
          share.queue.push(item);
          if (share.queue[0] === item) share.wake?.();
        });
      },
    });
  }
  return { manage, mcp };
}
export const toolBridge = createToolBridge();

import dns from 'node:dns';
import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIPv4, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
import { body, fromApp, headers } from '../remix/local.server.ts';
import { integrationErrors } from './errors.ts';
import { markdownAddress } from './markdownAddress.ts';
import { MarkdownSizeError, readMarkdownSource } from './markdownSource.ts';

// Keep the retry on public IPv4. Exclude special-purpose networks, multicast,
// reserved space and Azure's virtual platform address.
const blocked = new BlockList();
blocked.addSubnet('0.0.0.0', 8);
blocked.addSubnet('10.0.0.0', 8);
blocked.addSubnet('100.64.0.0', 10);
blocked.addSubnet('127.0.0.0', 8);
blocked.addAddress('168.63.129.16');
blocked.addSubnet('169.254.0.0', 16);
blocked.addSubnet('172.16.0.0', 12);
blocked.addSubnet('192.0.0.0', 24);
blocked.addSubnet('192.0.2.0', 24);
blocked.addSubnet('192.88.99.0', 24);
blocked.addSubnet('192.168.0.0', 16);
blocked.addSubnet('198.18.0.0', 15);
blocked.addSubnet('198.51.100.0', 24);
blocked.addSubnet('203.0.113.0', 24);
blocked.addSubnet('224.0.0.0', 3);

// Validate the exact address used by the socket. A separate DNS check before
// connecting would allow the hostname to resolve to a different destination.
const publicLookup: LookupFunction = (host, _, done) => {
  dns.lookup(host, 4, (error, address) => {
    if (error || !isIPv4(address) || blocked.check(address))
      done(error ?? new Error(integrationErrors.unsupported), '');
    else done(null, address, 4);
  });
};

function failure(status: number) {
  return new Response(null, { status, headers });
}

export async function downloadMarkdown(request: Request) {
  if (!fromApp(request, new URL(request.url))) return failure(403);
  const input = await body(request).catch(() => undefined);
  if (typeof input?.url !== 'string') return failure(400);
  const file = markdownAddress(input.url);
  if (!file?.direct || file.url !== input.url) return failure(400);
  const url = new URL(file.url);
  // Literal addresses bypass Node's lookup hook.
  if (
    url.protocol !== 'https:' ||
    url.port ||
    !url.hostname.includes('.') ||
    url.hostname.startsWith('[') ||
    isIPv4(url.hostname)
  )
    return failure(400);

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  let upstream: IncomingMessage | undefined;
  try {
    signal.throwIfAborted();
    // A fresh connection, no forwarded credentials and no redirect following.
    upstream = await new Promise<IncomingMessage>((resolve, reject) => {
      https
        .get(
          url,
          {
            agent: false,
            family: 4,
            lookup: publicLookup,
            signal,
            headers: { Accept: 'text/markdown, text/mdx, text/plain' },
          },
          resolve
        )
        .once('error', reject);
    });
    if (upstream.statusCode !== 200) return failure(502);
    const stream = Readable.toWeb(upstream) as ReadableStream<Uint8Array>;
    const source = new Response(stream, {
      headers: {
        'content-type': upstream.headers['content-type'] ?? '',
        'content-length': upstream.headers['content-length'] ?? '',
      },
    });
    const text = await readMarkdownSource(source, signal);
    return new Response(text, {
      headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' },
    });
  } catch (error) {
    return failure(error instanceof MarkdownSizeError ? 413 : 502);
  } finally {
    upstream?.destroy();
  }
}

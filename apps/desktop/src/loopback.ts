import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { Readable } from 'node:stream';
import { companionOrigin } from '../../page/src/library/platform.ts';

const { hostname, port, host } = new URL(companionOrigin);
type Handler = (request: Request) => Promise<Response>;

// This listener is only for browser handoffs. The editor never loads from
// this port and a process occupying it cannot take over the app's storage.
export function createLoopback(handler: Handler) {
  async function handle(input: IncomingMessage, output: ServerResponse) {
    const path = input.url ?? '';
    if (
      input.headers.host !== host ||
      !path.startsWith('/') ||
      path.startsWith('//') ||
      path.includes('\\') ||
      ['forwarded', 'x-forwarded-for', 'x-forwarded-host'].some(
        (key) => key in input.headers
      )
    ) {
      output.writeHead(403).end();
      return;
    }
    const abort = new AbortController();
    output.once('close', () => abort.abort());
    const headers = new Headers();
    for (const [name, value] of Object.entries(input.headers))
      if (typeof value === 'string') headers.set(name, value);
    const init: RequestInit & { duplex: 'half' } = {
      method: input.method,
      headers,
      signal: abort.signal,
      duplex: 'half',
      body:
        input.method === 'POST'
          ? (Readable.toWeb(input) as ReadableStream<Uint8Array>)
          : undefined,
    };
    const response = await handler(new Request(companionOrigin + path, init));
    output.writeHead(response.status, Object.fromEntries(response.headers));
    output.end(Buffer.from(await response.arrayBuffer()));
  }

  const server = createServer((input, output) => {
    void handle(input, output).catch(() => {
      if (!output.headersSent) output.writeHead(400);
      output.end();
    });
  });
  let opening: Promise<void> | undefined;
  return {
    start() {
      opening ??= new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(Number(port), hostname, () => {
          server.off('error', reject);
          resolve();
        });
      }).catch((error) => {
        opening = undefined;
        throw error;
      });
      return opening;
    },
    close() {
      server.close();
      server.closeAllConnections();
      opening = undefined;
    },
  };
}

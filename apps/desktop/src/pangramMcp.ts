import { setTimeout as delay } from 'node:timers/promises';
import {
  PangramError,
  type PangramRange,
} from '../../page/src/library/pangramProtocol.ts';
import { resource } from './pangramAuth.ts';
import { pangramRanges } from './pangramRanges.ts';

const version = '2025-11-25';
type Fields = Record<string, unknown>;

function object(value: unknown): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new PangramError('unverified');
  return value as Fields;
}

function failure(status: number, content?: unknown) {
  if (status === 401) return new PangramError('expired');
  if (status === 402) return new PangramError('credits');
  if (status === 403) return new PangramError('access');
  if (status === 429) return new PangramError('limit');
  if (status === 413 || status === 422) return new PangramError('invalid');
  // A tool can return a provider error inside a successful JSON-RPC reply.
  // Never display, persist or log a response that might contain document text.
  const message = JSON.stringify(content ?? '').slice(0, 2048);
  if (
    /insufficient.{0,30}credits?|credit balance|out of credits|payment required/i.test(
      message
    )
  )
    return new PangramError('credits');
  if (/rate limit|too many requests/i.test(message))
    return new PangramError('limit');
  if (/too (short|long)|minimum (length|of)|maximum (length|of)/i.test(message))
    return new PangramError('invalid');
  return new PangramError('failed');
}

function reply(data: string, id: number) {
  const packet = object(JSON.parse(data));
  if (packet.jsonrpc !== '2.0' || packet.id !== id) return;
  if (packet.error) throw failure(0, packet.error);
  return object(packet.result);
}

// Streamable HTTP can return one JSON object or an SSE stream with progress
// notifications. Stop at the matching result, even on a persistent stream.
async function read(response: Response, id: number) {
  const type = response.headers.get('content-type')?.split(';')[0]?.trim();
  const reader = response.body?.getReader();
  if (!reader) throw new PangramError('failed');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      size += value?.length ?? 0;
      if (size > 4 * 1024 * 1024) throw new PangramError('unverified');
      buffer += decoder.decode(value, { stream: !done });
      if (type === 'application/json') {
        if (!done) continue;
        const result = reply(buffer, id);
        if (result) return result;
        break;
      }
      if (type !== 'text/event-stream') break;
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : events.pop()!;
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (!data) continue;
        const result = reply(data, id);
        if (result) return result;
      }
      if (done) break;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  throw new PangramError('unverified');
}

async function connect(token: string, signal: AbortSignal) {
  let next = 0;
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + token,
    Accept: 'application/json, text/event-stream',
    'Content-Type': 'application/json',
  };
  async function send(
    method: string,
    params: Fields = {},
    notify = false
  ): Promise<Fields> {
    signal.throwIfAborted();
    const id = ++next;
    const response = await fetch(resource, {
      method: 'POST',
      headers: { ...headers },
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      signal,
      body: JSON.stringify({
        jsonrpc: '2.0',
        ...(!notify && { id }),
        method,
        params,
      }),
    });
    if (!response.ok || notify) {
      void response.body?.cancel().catch(() => {});
      if (!response.ok) throw failure(response.status);
      return {};
    }
    if (method === 'initialize') {
      const session = response.headers.get('mcp-session-id');
      if (session) headers['Mcp-Session-Id'] = session;
    }
    return read(response, id);
  }
  const init = await send('initialize', {
    protocolVersion: version,
    capabilities: {},
    clientInfo: { name: 'GT Page', version: '0.0.1' },
  });
  const protocol = init.protocolVersion;
  if (
    protocol !== version &&
    protocol !== '2025-06-18' &&
    protocol !== '2025-03-26'
  )
    throw new PangramError('unverified');
  headers['MCP-Protocol-Version'] = protocol;
  await send('notifications/initialized', {}, true);
  return send;
}

function resultData(result: Fields) {
  if (result.isError) throw failure(0, result.content);
  if (result.structuredContent) return result.structuredContent;
  if (Array.isArray(result.content)) {
    for (const part of result.content) {
      if (part?.type === 'text' && typeof part.text === 'string') {
        try {
          return JSON.parse(part.text);
        } catch {
          /* Ignore prose. */
        }
      }
    }
  }
  throw new PangramError('unverified');
}

export async function checkPangram(
  accessToken: string,
  text: string,
  signal: AbortSignal
): Promise<PangramRange[]> {
  const active = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
  const request = await connect(accessToken, active);
  const { tools } = await request('tools/list');
  const detector =
    Array.isArray(tools) && tools.find((tool) => tool?.name === 'check_for_ai');
  if (!detector) throw new PangramError('access');
  const properties = object(object(detector.inputSchema).properties);
  if (!properties.text || !properties.include_segments)
    throw new PangramError('unverified');

  // Use the detector's default model. After submission only ever poll the
  // same task. Resending the text would initiate another billable scan.
  let task: string | undefined;
  for (;;) {
    const result = await request('tools/call', {
      name: 'check_for_ai',
      arguments: {
        ...(task ? { task_id: task } : { text }),
        include_segments: true,
      },
    });
    active.throwIfAborted();
    const data = object(resultData(result));
    if (data.stage === 'STAGE_FAILED') throw failure(0, data.error);
    if (
      data.stage === 'STAGE_SUCCESS' ||
      (data.stage === undefined &&
        (Array.isArray(data.windows) || Array.isArray(data.segments)))
    ) {
      try {
        return pangramRanges(text, data);
      } catch {
        throw new PangramError('unverified');
      }
    }
    const id = data.task_id;
    if (
      !properties.task_id ||
      typeof id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,256}$/.test(id) ||
      (task && task !== id)
    )
      throw new PangramError('unverified');
    task = id;
    await delay(750, undefined, { signal: active });
  }
}

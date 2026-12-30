import { bridgeErrors } from './errors.ts';
import { object } from './edits.ts';
import { headers, json } from './local.server.ts';
import { toolDefinitions, toolInstructions } from './toolDefinitions.ts';

type Payload = Record<string, unknown>;
type RequestId = string | number;
type Relay = {
  connect: () => boolean;
  call: (id: RequestId, name: string, args: Payload) => Promise<Payload>;
  cancel: (id: RequestId) => void;
};

function validId(value: unknown): value is RequestId {
  return typeof value === 'string'
    ? value.length <= 256
    : Number.isSafeInteger(value);
}

// JSON.parse accepts deeper input than the serializer used to relay it.
function bounded(value: unknown, depth = 0): boolean {
  if (value === null || typeof value !== 'object') return true;
  return (
    depth < 32 && Object.values(value).every((item) => bounded(item, depth + 1))
  );
}

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26'];
const versions = [modern, ...legacy];
const prefix = 'io.modelcontextprotocol/';
const serverInfo = { name: 'gt.page', version: '0.0.1' };
const capabilities = { tools: {} };
const maxBytes = 1_500_000;

function failure(
  id: unknown,
  code: number,
  message: string,
  status = 400,
  data?: object
) {
  return json({ jsonrpc: '2.0', id, error: { code, message, data } }, status);
}

async function parse(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let size = 0;
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  request.signal.addEventListener('abort', cancel);
  try {
    for (;;) {
      request.signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if ((size += value.byteLength) > maxBytes) {
        cancel();
        return failure(null, -32600, 'Request too large', 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    cancel();
    return failure(null, -32700, 'Parse error');
  } finally {
    request.signal.removeEventListener('abort', cancel);
  }
}

function decodeName(name: string | null) {
  const encoded = name?.match(/^=\?base64\?([A-Za-z0-9+/]+=*)\?=$/);
  if (!encoded?.[1]) return name;
  const bytes = Buffer.from(encoded[1], 'base64');
  return bytes.toString('base64') === encoded[1]
    ? bytes.toString('utf8')
    : null;
}

// The caller authenticates the local endpoint and supplies only the tools
// granted to this request. No client identity or session is inferred here.
export async function handleMcp(
  request: Request,
  relay: Relay
): Promise<Response> {
  if (request.method !== 'POST')
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: 'POST' },
    });
  const http = request.headers;
  if (
    http.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    return failure(null, -32600, 'Expected application/json', 415);
  const accept = http.get('accept');
  if (
    accept &&
    !accept
      .split(',')
      .some((type) =>
        ['application/json', 'application/*', '*/*'].includes(
          type.split(';')[0]!.trim().toLowerCase()
        )
      )
  )
    return failure(null, -32600, 'This endpoint returns application/json', 406);
  if (Number(http.get('content-length')) > maxBytes)
    return failure(null, -32600, 'Request too large', 413);
  const rpc = await parse(request);
  if (request.signal.aborted)
    return new Response(null, { status: 408, headers });
  if (rpc instanceof Response) return rpc;
  if (
    !object(rpc) ||
    rpc.jsonrpc !== '2.0' ||
    typeof rpc.method !== 'string' ||
    !rpc.method ||
    'result' in rpc ||
    'error' in rpc ||
    (rpc.id !== undefined && !validId(rpc.id))
  )
    return failure(null, -32600, 'Invalid request');
  const { method, id } = rpc;
  const params = rpc.params === undefined ? {} : rpc.params;
  if (!object(params) || (params._meta !== undefined && !object(params._meta)))
    return failure(id, -32602, 'Invalid params');

  // Legacy clients negotiate in initialize. Modern clients identify the
  // protocol on each request and mirror routing fields in HTTP headers.
  const version = http.get('mcp-protocol-version');
  const meta = params._meta;
  const declared = meta?.[prefix + 'protocolVersion'];
  const latest = version === modern;
  if (version !== null && !versions.includes(version))
    return failure(id, -32022, 'Unsupported protocol version', 400, {
      requested: version,
      supported: versions,
    });
  if (latest && declared === undefined)
    return failure(id, -32602, 'Missing protocol version');
  if (
    (declared !== undefined && declared !== version) ||
    ((latest || http.has('mcp-method')) && http.get('mcp-method') !== method) ||
    (((latest && method === 'tools/call') || http.has('mcp-name')) &&
      decodeName(http.get('mcp-name')) !== params.name)
  )
    return failure(id, -32020, 'MCP headers do not match request');
  // Recheck the grant after the asynchronous body read. The tab may have
  // revoked it while the request was in transit.
  if (!relay.connect()) return new Response(null, { status: 401, headers });
  if (id === undefined) {
    if (!method.startsWith('notifications/'))
      return new Response(null, { status: 400, headers });
    if (method === 'notifications/cancelled' && validId(params.requestId))
      relay.cancel(params.requestId);
    return new Response(null, { status: 202, headers });
  }
  if (latest && !object(meta?.[prefix + 'clientCapabilities']))
    return failure(id, -32602, 'Missing client capabilities');

  function result(fields: object) {
    const response = latest
      ? {
          resultType: 'complete',
          _meta: { [prefix + 'serverInfo']: serverInfo },
          ...fields,
        }
      : fields;
    return json({ jsonrpc: '2.0', id, result: response });
  }
  if (method === 'server/discover' && latest)
    return result({
      supportedVersions: versions,
      capabilities,
      instructions: toolInstructions,
    });
  if (method === 'initialize' && !latest) {
    const requested = params.protocolVersion;
    if (typeof requested !== 'string' || !requested)
      return failure(id, -32602, 'Missing protocol version');
    return result({
      protocolVersion: legacy.includes(requested) ? requested : legacy[0],
      capabilities,
      serverInfo,
      instructions: toolInstructions,
    });
  }
  if (method === 'ping') return result({});
  if (method === 'tools/list') return result({ tools: toolDefinitions });
  if (method !== 'tools/call')
    return failure(id, -32601, 'Method not found', latest ? 404 : 200);
  const name = params.name;
  const args = params.arguments === undefined ? {} : params.arguments;
  if (
    typeof name !== 'string' ||
    !toolDefinitions.some((tool) => tool.name === name) ||
    !object(args) ||
    !bounded(args)
  )
    return failure(id, -32602, 'Unknown tool or invalid arguments', 200);
  try {
    const response = await relay.call(id, name, args);
    if (typeof response.error === 'string')
      return result({
        isError: true,
        content: [{ type: 'text', text: response.error }],
      });
    return result({
      content: [{ type: 'text', text: JSON.stringify(response) }],
    });
  } catch {
    return result({
      isError: true,
      content: [{ type: 'text', text: bridgeErrors.failed }],
    });
  }
}

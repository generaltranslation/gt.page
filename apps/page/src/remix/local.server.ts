export const headers = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};
export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers });
}
export function error(message: string, status = 400) {
  return json({ error: message }, status);
}
export async function body(request: Request, maxBytes = 1_500_000) {
  const reader = request.body?.getReader();
  if (!reader) return;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > maxBytes) {
      await reader.cancel();
      return;
    }
    chunks.push(value);
  }
  const input: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (input && typeof input === 'object' && !Array.isArray(input))
    return input as Record<string, unknown>;
}

export function isLoopback(request: Request, url: URL, allowLocalhost = false) {
  return (
    url.protocol === 'http:' &&
    (url.hostname === '127.0.0.1' ||
      (allowLocalhost && url.hostname === 'localhost')) &&
    request.headers.get('host') === url.host &&
    !request.headers.has('forwarded') &&
    !request.headers.has('x-forwarded-host') &&
    !request.headers.has('x-forwarded-for')
  );
}

export function fromApp(request: Request, url: URL) {
  return (
    request.method === 'POST' &&
    request.headers.get('origin') === url.origin &&
    request.headers.get('content-type')?.split(';')[0] === 'application/json'
  );
}

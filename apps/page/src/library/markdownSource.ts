import { UserError } from '../editor/locale.ts';
import { integrationErrors } from './errors.ts';

export const maxMarkdownBytes = 2 * 1024 * 1024;

export class MarkdownSizeError extends UserError {}

// Keep the BOM and line endings for GitHub's exact commit base.
export async function readUtf8(response: Response, signal: AbortSignal) {
  if (!response.body) throw new UserError(integrationErrors.invalid);
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel);
  try {
    if (Number(response.headers.get('content-length')) > maxMarkdownBytes)
      throw new MarkdownSizeError(integrationErrors.tooLarge);
    // Content-Length may be missing or describe the compressed response.
    let remaining = maxMarkdownBytes;
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    let text = '';
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (!done) {
        remaining -= value.byteLength;
        if (remaining < 0)
          throw new MarkdownSizeError(integrationErrors.tooLarge);
      }
      try {
        text += decoder.decode(value, { stream: !done });
      } catch {
        throw new UserError(integrationErrors.invalid);
      }
      if (done) return text;
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

export function markdownMediaType(response: Response) {
  const type = response.headers.get('content-type')?.split(';')[0]?.trim();
  if (type && /^(?:text|application)\/(?:x-)?(?:markdown|mdx)$/i.test(type))
    return /mdx$/i.test(type) ? 'mdx' : 'md';
  if (!type || /^(?:text\/plain|application\/octet-stream)$/i.test(type))
    return 'plain';
}

export async function readMarkdownSource(
  response: Response,
  signal: AbortSignal
) {
  if (
    response.status !== 200 ||
    !response.body ||
    !markdownMediaType(response)
  ) {
    void response.body?.cancel().catch(() => {});
    if (response.status === 413)
      throw new MarkdownSizeError(integrationErrors.tooLarge);
    throw new UserError(integrationErrors.markdown);
  }

  // Some sites send their HTML shell with status 200 even on a missing path.
  const text = (await readUtf8(response, signal)).replace(/^\uFEFF/, '');
  if (
    !text.trim() ||
    text.includes('\0') ||
    /^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(text)
  )
    throw new UserError(integrationErrors.markdown);
  return text;
}

import { object, type ModelInput } from './edits.ts';

// User-supplied provider URLs are contacted by the browser only. A server-side
// proxy would give external requests access to the server's local network.
export function compatibleEndpoint(baseURL: string): string {
  const value = baseURL.trim();
  const invalid = new Error(
    'Enter an HTTPS API base URL without credentials, a query or a fragment. HTTP works on loopback only.'
  );
  const authority = /^https?:\/\/([^/]+)/i.exec(value)?.[1];
  if (!authority || authority.includes('@') || /[\\?#\s]/.test(value))
    throw invalid;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid;
  }
  const loopback =
    url.hostname === 'localhost' ||
    url.hostname === '[::1]' ||
    /^127\.\d+\.\d+\.\d+$/.test(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !loopback))
    throw invalid;
  const path = url.pathname.replace(/\/+$/, '');
  const suffix = '/chat/completions';
  return url.origin + path + (path.endsWith(suffix) ? '' : suffix);
}

// Only these locally authored errors are safe to surface in Customize.
class ProviderError extends Error {}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(
      'The model returned invalid JSON. Try another model or a smaller change.'
    );
  }
}

async function read(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body)
    throw new ProviderError('The provider sent an empty response.');
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel);
  try {
    // Count decoded bytes even when the server omits Content-Length.
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let remaining = 2 * 1024 * 1024;
    let text = '';
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      remaining -= value.byteLength;
      if (remaining < 0)
        throw new ProviderError(
          'The response is too large. Ask for a smaller change.'
        );
      text += decoder.decode(value, { stream: true });
    }
    return parse(text + decoder.decode());
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

function answer(data: unknown): unknown {
  const choice: unknown =
    object(data) && Array.isArray(data.choices) ? data.choices[0] : undefined;
  if (
    !object(choice) ||
    !object(choice.message) ||
    choice.message.refusal ||
    typeof choice.message.content !== 'string' ||
    (choice.finish_reason !== undefined && choice.finish_reason !== 'stop')
  )
    throw new ProviderError(
      'The model did not finish a text reply. Try a smaller change or another model.'
    );
  const text = choice.message.content.trim();
  // Accept a single Markdown wrapper without extracting edits from prose.
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n[ \t]*```$/i.exec(text);
  return parse(fenced?.[1] ?? text);
}

export async function askCompatible(
  baseURL: string,
  key: string,
  input: ModelInput,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted();
  const endpoint = compatibleEndpoint(baseURL);
  const token = key.trim();
  if (token && /[^\x21-\x7e]/.test(token))
    throw new Error('Check the provider API key.');
  if (!input.model.trim()) throw new Error('Enter a model ID.');
  // Many compatible APIs implement messages but lack response_format support.
  const system =
    input.instructions +
    '\nReturn only one JSON object matching this JSON Schema, with no extra text:\n' +
    JSON.stringify(input.schema);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      mode: 'cors',
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: JSON.stringify({
        model: input.model.trim(),
        messages: [
          { role: 'system', content: system },
          ...input.messages.map(({ role, content }) => ({ role, content })),
        ],
        stream: false,
      }),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 401 || response.status === 403)
        throw new ProviderError('Check your API key and model access.');
      if (response.status === 429)
        throw new ProviderError(
          'The provider reached a usage limit. Try again later.'
        );
      throw new ProviderError(
        'The provider declined the request. Check the API base URL, model ID and context limit.'
      );
    }
    return answer(await read(response, signal));
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ProviderError) throw error;
    throw new Error(
      'Could not reach the provider. Check the URL and whether it allows browser requests from gt.page (CORS).'
    );
  }
}

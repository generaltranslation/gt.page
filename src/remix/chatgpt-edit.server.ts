import {
  EditError as ChatGPTError,
  applyEdits,
  maxSourceBytes,
  modelInput,
  object,
  type Sources,
  type EditRequest,
} from './edits.ts';
export { ChatGPTError, type EditRequest };
const modelId = /^[\w.-][\w.:-]{0,127}$/;

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ChatGPTError('ChatGPT sent an invalid response. Try again.');
  }
}

// Never forward raw upstream messages, headers or network exceptions to the UI.
function upstream(response: Response, problem: unknown) {
  const cause =
    object(problem) && object(problem.error) ? problem.error : problem;
  const code =
    object(cause) &&
    typeof cause.code === 'string' &&
    /^[a-z_]{1,96}$/.test(cause.code)
      ? cause.code
      : 'request_failed';
  let status = response.ok ? 502 : response.status;
  let message = 'ChatGPT could not complete this request. Try again.';
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
    status = 429;
    message =
      'ChatGPT usage limit reached. Check https://chatgpt.com/settings/usage before trying again.';
  } else if (
    code === 'subscription_sharing_usage_unavailable' ||
    status === 503
  ) {
    status = 503;
    message = 'ChatGPT is temporarily unavailable. Try again later.';
  } else if (code === 'subscription_sharing_invalid_user' || status === 401) {
    status = 401;
    message = 'Please sign in to ChatGPT again.';
  } else if (
    code === 'subscription_sharing_user_not_eligible' ||
    status === 403
  ) {
    status = 403;
    message = 'Your ChatGPT account or workspace does not allow this request.';
  } else if (
    code === 'subscription_sharing_unsupported_capability' ||
    status === 400
  ) {
    status = 400;
    message =
      'ChatGPT could not process this request. Try another model or a shorter request.';
  }
  return new ChatGPTError(
    message,
    status,
    code,
    response.headers.get('x-request-id') ?? undefined
  );
}

// Enforce limits even when Content-Length is missing (e.g. chunked SSE).
async function* chunks(response: Response, signal: AbortSignal, limit: number) {
  if (!response.body)
    throw new ChatGPTError('ChatGPT returned an empty response.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel);
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      limit -= value.byteLength;
      if (limit < 0)
        throw new ChatGPTError(
          'The ChatGPT response is too large. Ask for a smaller change.'
        );
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

async function readJSON(response: Response, signal: AbortSignal) {
  let text = '';
  for await (const part of chunks(response, signal, 1024 * 1024)) text += part;
  return parse(text);
}

async function openAI<T>(
  accessToken: string,
  signal: AbortSignal,
  path: 'models' | 'responses',
  read: (response: Response, signal: AbortSignal) => Promise<T>,
  input?: object
): Promise<T> {
  signal.throwIfAborted();
  if (!accessToken.trim() || /\s/.test(accessToken))
    throw new ChatGPTError(
      'Please sign in to ChatGPT again.',
      401,
      'invalid_token'
    );
  try {
    const response = await fetch('https://api.openai.com/v1/' + path, {
      method: input ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        ...(input && { 'Content-Type': 'application/json' }),
      },
      signal,
      cache: 'no-store',
      redirect: 'error',
      body: input ? JSON.stringify(input) : undefined,
    });
    if (!response.ok) {
      const problem = await readJSON(response, signal).catch(() => undefined);
      throw upstream(response, problem);
    }
    return await read(response, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof ChatGPTError) throw error;
    throw new ChatGPTError(
      'Could not reach ChatGPT. Check your connection and try again.',
      502,
      'connection_error'
    );
  }
}

export async function listModels(
  accessToken: string,
  signal: AbortSignal
): Promise<{ id: string; name: string }[]> {
  const data = await openAI(accessToken, signal, 'models', readJSON);
  if (!object(data) || !Array.isArray(data.models))
    throw new ChatGPTError('Could not load the ChatGPT model list.');
  const models: { id: string; name: string }[] = [];
  for (const model of data.models) {
    if (
      object(model) &&
      model.visibility === 'list' &&
      typeof model.slug === 'string' &&
      modelId.test(model.slug) &&
      typeof model.display_name === 'string' &&
      model.display_name.trim()
    ) {
      models.push({ id: model.slug, name: model.display_name });
    }
  }
  return models;
}

// Sign in with ChatGPT requires HTTP streaming with store:false. A failure
// may follow valid output, so no edit may run until response.completed.
async function collect(response: Response, signal: AbortSignal) {
  let buffer = '';
  let output = '';
  for await (const chunk of chunks(response, signal, 12 * 1024 * 1024)) {
    buffer += chunk;
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop()!;
    for (const event of events) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart())
        .join('\n');
      if (!data || data === '[DONE]') continue;
      const item = parse(data);
      if (!object(item)) throw new ChatGPTError('Invalid ChatGPT response.');
      if (item.type === 'response.failed' || item.type === 'error')
        throw upstream(response, item.response ?? item);
      if (item.type === 'response.incomplete')
        throw new ChatGPTError('ChatGPT did not finish. Try a smaller change.');
      if (item.type === 'response.refusal.done')
        throw new ChatGPTError(
          'ChatGPT declined this request. Try rephrasing it.'
        );
      if (
        item.type === 'response.output_text.delta' &&
        typeof item.delta === 'string'
      ) {
        output += item.delta;
        if (output.length > maxSourceBytes)
          throw new ChatGPTError('Ask for a smaller change.');
      }
      if (item.type === 'response.completed') return parse(output);
    }
  }
  throw new ChatGPTError(
    'ChatGPT disconnected before finishing. Try again.',
    502,
    'interrupted'
  );
}

export async function editWithChatGPT(
  accessToken: string,
  request: EditRequest,
  signal: AbortSignal
): Promise<{ reply: string; sources: Sources }> {
  signal.throwIfAborted();
  const { model, instructions, messages, schema } = modelInput(request);
  if (!modelId.test(model)) throw new ChatGPTError('Invalid model.', 400);
  const output = await openAI(accessToken, signal, 'responses', collect, {
    model,
    instructions,
    input: messages,
    text: {
      format: {
        type: 'json_schema',
        name: 'editor_response',
        strict: true,
        schema,
      },
    },
    stream: true,
    store: false,
  });
  signal.throwIfAborted();
  return applyEdits(output, request.sources);
}

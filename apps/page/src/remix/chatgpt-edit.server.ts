import {
  writingModels,
  type ChatGPTModel,
  type ModelFamily,
} from '../library/chatgptModels.ts';
import { builtInChecks } from '../editor/checks.ts';
import { fixEdit, fixLimits } from '../editor/fixLimits.ts';
import type { FixIssue, FixResult } from '../editor/fixes.ts';
import { chatAuthErrors, chatErrors } from './errors.ts';
import * as prompts from './prompts.server.ts';
import {
  EditError as ChatGPTError,
  applyEdits,
  maxSourceBytes,
  modelInput,
  object,
  type ModelInput,
  type Sources,
  type EditRequest,
} from './edits.ts';
export { ChatGPTError, type EditRequest };
const modelId = /^[\w.-][\w.:-]{0,127}$/;

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ChatGPTError(chatErrors.response);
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
  let message = chatErrors.failed;
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
    status = 429;
    message = chatErrors.limit;
  } else if (
    code === 'subscription_sharing_usage_unavailable' ||
    status === 503
  ) {
    status = 503;
    message = chatErrors.busy;
  } else if (code === 'subscription_sharing_invalid_user' || status === 401) {
    status = 401;
    message = chatAuthErrors.disconnected;
  } else if (
    code === 'subscription_sharing_user_not_eligible' ||
    status === 403
  ) {
    status = 403;
    message = chatErrors.denied;
  } else if (
    code === 'subscription_sharing_unsupported_capability' ||
    status === 400
  ) {
    status = 400;
    message = chatErrors.unsupported;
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
  if (!response.body) throw new ChatGPTError(chatErrors.response);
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
      if (limit < 0) throw new ChatGPTError(chatErrors.size);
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
    throw new ChatGPTError(chatAuthErrors.disconnected, 401, 'invalid_token');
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
    throw new ChatGPTError(chatErrors.connection, 502, 'connection_error');
  }
}

// If the preferred family isn't available on this plan, fall back to
// OpenAI's account default or the first current model in catalog order.
export function defaultModel(
  models: ChatGPTModel[],
  preferred?: ModelFamily
): string {
  const choices = writingModels(models);
  const model =
    (preferred && choices.find((item) => item.family === preferred)) ??
    models.find((item) => item.default) ??
    choices[0];
  if (!model) throw new ChatGPTError(chatErrors.models);
  return model.id;
}

export async function listModels(
  accessToken: string,
  signal: AbortSignal
): Promise<ChatGPTModel[]> {
  const data = await openAI(accessToken, signal, 'models', readJSON);
  if (!object(data) || !Array.isArray(data.models))
    throw new ChatGPTError(chatErrors.models);
  const models: ChatGPTModel[] = [];
  const seen = new Set<string>();
  for (const model of data.models) {
    if (
      object(model) &&
      model.visibility === 'list' &&
      typeof model.slug === 'string' &&
      modelId.test(model.slug) &&
      typeof model.display_name === 'string' &&
      model.display_name.trim() &&
      !seen.has(model.slug)
    ) {
      seen.add(model.slug);
      const item: ChatGPTModel = { id: model.slug, name: model.display_name };
      if (model.is_default === true || data.default_model === model.slug)
        item.default = true;
      models.push(item);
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
      if (!object(item)) throw new ChatGPTError(chatErrors.response);
      if (item.type === 'response.failed' || item.type === 'error')
        throw upstream(response, item.response ?? item);
      if (item.type === 'response.incomplete')
        throw new ChatGPTError(chatErrors.interrupted);
      if (item.type === 'response.refusal.done')
        throw new ChatGPTError(chatErrors.refused);
      if (
        item.type === 'response.output_text.delta' &&
        typeof item.delta === 'string'
      ) {
        output += item.delta;
        if (output.length > maxSourceBytes)
          throw new ChatGPTError(chatErrors.size);
      }
      if (item.type === 'response.completed') return parse(output);
    }
  }
  throw new ChatGPTError(chatErrors.interrupted, 502, 'interrupted');
}

async function structuredResponse(
  accessToken: string,
  name: string,
  { model, instructions, messages, schema }: ModelInput,
  signal: AbortSignal
): Promise<unknown> {
  signal.throwIfAborted();
  if (!modelId.test(model)) throw new ChatGPTError(chatErrors.model, 400);
  const output = await openAI(accessToken, signal, 'responses', collect, {
    model,
    instructions,
    input: messages,
    text: {
      format: {
        type: 'json_schema',
        name,
        strict: true,
        schema,
      },
    },
    stream: true,
    store: false,
  });
  signal.throwIfAborted();
  return output;
}

export async function editWithChatGPT(
  accessToken: string,
  request: EditRequest,
  signal: AbortSignal
): Promise<{ reply: string; sources: Sources }> {
  const output = await structuredResponse(
    accessToken,
    'editor_response',
    modelInput(request, prompts.editor),
    signal
  );
  return applyEdits(output, request.sources);
}

function fixesSchema(review: boolean) {
  const properties = {
    id: { type: 'integer' },
    ...(review && {
      decision: { type: 'string', enum: ['approve', 'revise', 'decline'] },
    }),
    original: { type: ['string', 'null'] },
    replacement: { type: ['string', 'null'] },
  };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['fixes'],
    properties: {
      fixes: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: Object.keys(properties),
          properties,
        },
      },
    },
  };
}

function comment(type: unknown) {
  const check = builtInChecks.find((item) => item.id === type);
  if (!check)
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  return { type: check.id, comment: check.description };
}

function validReplacement(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= fixLimits.text &&
    (!value || !!value.trim()) &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)
  );
}

function reviewDraft(value: unknown, issue: FixIssue) {
  if (value === undefined) return;
  if (
    !object(value) ||
    !Array.isArray(value.problems) ||
    value.problems.length > builtInChecks.length ||
    !validReplacement(value.replacement) ||
    (value.original !== undefined &&
      (typeof value.original !== 'string' || !value.replacement)) ||
    value.replacement === (value.original ?? issue.text)
  )
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  // Derive the preview from the validated excerpt, never renderer-supplied prose.
  const edit = fixEdit(issue, value.replacement, value.original);
  if (!edit) throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  return {
    original: value.original,
    replacement: value.replacement,
    result: edit.result,
    copiesContext: edit.copiesContext,
    problems: Array.from(value.problems, comment),
  };
}

// Only send the selected passages and bounded context to OpenAI. The
// desktop renderer cannot supply instructions or custom rule descriptions.
export function checkedFixIssue(value: unknown, id: number) {
  if (
    !object(value) ||
    value.id !== id ||
    typeof value.type !== 'string' ||
    typeof value.text !== 'string' ||
    !value.text.trim() ||
    value.text.length > fixLimits.text ||
    typeof value.before !== 'string' ||
    value.before.length > fixLimits.context ||
    typeof value.after !== 'string' ||
    value.after.length > fixLimits.context
  )
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  const { type, text, before, after } = value;
  const issue: FixIssue = { id, type, text, before, after };
  return {
    ...issue,
    ...comment(type),
    review: reviewDraft(value.review, issue),
  };
}

export async function suggestFixes(
  accessToken: string,
  model: string,
  issues: unknown,
  signal: AbortSignal
): Promise<FixResult[]> {
  if (
    !Array.isArray(issues) ||
    !issues.length ||
    issues.length > fixLimits.batch
  )
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  const passages = Array.from(issues, checkedFixIssue);
  const reviewing = !!passages[0]?.review;
  if (passages.some((item) => !!item.review !== reviewing))
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  const output = await structuredResponse(
    accessToken,
    reviewing ? 'writing_review' : 'writing_fixes',
    {
      model,
      instructions: reviewing ? prompts.review : prompts.fixes,
      messages: [{ role: 'user', content: JSON.stringify(passages) }],
      schema: fixesSchema(reviewing),
    },
    signal
  );
  if (
    !object(output) ||
    !Array.isArray(output.fixes) ||
    output.fixes.length !== passages.length
  )
    throw new ChatGPTError(chatErrors.response);
  // IDs belong to this batch only. Never assign a suggestion by reply order.
  const results: FixResult[] = [];
  for (const fix of output.fixes) {
    if (!object(fix)) throw new ChatGPTError(chatErrors.response);
    const { id, original, replacement, decision } = fix;
    if (
      typeof id !== 'number' ||
      !Number.isInteger(id) ||
      !passages[id] ||
      results[id] ||
      (original != null &&
        (typeof original !== 'string' ||
          !original.trim() ||
          original.length > fixLimits.text + 2 * fixLimits.context)) ||
      (replacement !== null && !validReplacement(replacement))
    )
      throw new ChatGPTError(chatErrors.response);
    const passage = passages[id];
    const { review } = passage;
    if (review) {
      if (
        original === undefined ||
        (decision !== 'approve' &&
          decision !== 'revise' &&
          decision !== 'decline')
      )
        throw new ChatGPTError(chatErrors.response);

      // Approve the exact draft that passed the local check. The reviewer
      // cannot approve an alternate edit and skip the next grading pass.
      if (
        decision === 'approve' &&
        !review.copiesContext &&
        !review.problems.length &&
        original === null &&
        replacement === null
      ) {
        results[id] = {
          id,
          approved: true,
          ...(review.original && { original: review.original }),
          replacement: review.replacement,
        };
        continue;
      }
      if (
        decision !== 'revise' ||
        replacement === null ||
        (original !== null && !fixEdit(passage, replacement, original)) ||
        (replacement === review.replacement &&
          (original ?? passage.text) === (review.original ?? passage.text))
      ) {
        // Invalid approvals and revisions also end this attempt, but only
        // an explicit decline is a reusable decision.
        results[id] = {
          id,
          approved: false,
          replacement: null,
          ...(decision === 'decline' &&
            original === null &&
            replacement === null && { declined: true }),
        };
        continue;
      }
    }
    const expanded = original && original !== passage.text;
    results[id] = {
      id,
      ...(review && { approved: false }),
      ...(expanded && { original }),
      replacement:
        replacement === (original ?? passage.text) ? null : replacement,
    };
  }
  return results;
}

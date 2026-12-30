import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ChatGPTError,
  editWithChatGPT,
  listModels,
  type EditRequest,
} from '../src/remix/chatgpt-edit.server.ts';

const token = 'test-credential';
const signal = new AbortController().signal;
const request: EditRequest = {
  model: 'test-model',
  history: [
    { role: 'user', text: 'Which checks run?' },
    { role: 'assistant', text: 'The checks in grading/analyze.ts.' },
  ],
  prompt: 'Add a new check',
  sources: {
    'Page.tsx': 'export default function Page() {}',
    'grading/analyze.ts': 'export function grade() { return 1 }',
  },
};

function event(payload: object) {
  return 'data: ' + JSON.stringify(payload) + '\r\n\r\n';
}

function delta(text: string) {
  return event({ type: 'response.output_text.delta', delta: text });
}

const completed = event({ type: 'response.completed' });

function answer(edits: unknown[] = []) {
  return delta(JSON.stringify({ reply: 'Here you go.', edits })) + completed;
}

test('lists only selectable ChatGPT models in server order', async (t) => {
  const get = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      models: [
        { slug: 'b', display_name: 'Beta', visibility: 'list' },
        { slug: 'hidden', display_name: 'Hidden', visibility: 'hide' },
        { display_name: 'Broken', visibility: 'list' },
        { slug: 'a', display_name: 'Alpha', visibility: 'list' },
      ],
    })
  );
  assert.deepEqual(await listModels(token, signal), [
    { id: 'b', name: 'Beta' },
    { id: 'a', name: 'Alpha' },
  ]);
  const [url, init] = get.mock.calls[0]!.arguments;
  assert.equal(url, 'https://api.openai.com/v1/models');
  assert.equal(init?.method, 'GET');
  assert.equal(
    new Headers(init?.headers).get('Authorization'),
    'Bearer ' + token
  );
  assert.equal(init?.cache, 'no-store');
  assert.equal(init?.redirect, 'error');
});

test('sends editor source and history, applies literal edits and whole files after split SSE chunks', async (t) => {
  const reply = 'Added a check. 🖋';
  const edits = [
    { file: 'grading/analyze.ts', find: 'return 1', content: "return '$&'" },
    {
      file: 'Page.tsx',
      find: null,
      content: "export {default} from './ui/New'",
    },
    { file: 'ui/New.tsx', find: null, content: 'export default () => null' },
  ];
  const output = JSON.stringify({ reply, edits });
  const stream =
    ': heartbeat\r\n\r\n' +
    delta(output.slice(0, 10)) +
    delta(output.slice(10)) +
    completed;
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const byte of new TextEncoder().encode(stream))
              controller.enqueue(Uint8Array.of(byte));
            controller.close();
          },
        })
      )
  );
  const original = structuredClone(request.sources);
  const result = await editWithChatGPT(
    token,
    {
      ...request,
      document: 'private draft',
      compileError: 'Unexpected token in Page.tsx',
      runtimeError: 'private exception',
    } as EditRequest,
    signal
  );
  const [url, init] = post.mock.calls[0]!.arguments;
  assert.equal(url, 'https://api.openai.com/v1/responses');
  assert.equal(init?.method, 'POST');
  assert.equal(init?.signal, signal);
  assert.equal(
    new Headers(init?.headers).get('Authorization'),
    'Bearer ' + token
  );
  const body = init?.body;
  assert.ok(typeof body === 'string');
  assert.doesNotMatch(body, /test-credential|private draft|private exception/);
  assert.match(body, /Unexpected token in Page.tsx/);
  const { model, input, instructions, text, ...options } = JSON.parse(body);
  assert.equal(model, request.model);
  assert.equal(typeof instructions, 'string');
  assert.equal(text.format.type, 'json_schema');
  assert.equal(text.format.strict, true);
  assert.deepEqual(options, { stream: true, store: false });
  assert.ok(input[0].content.endsWith(JSON.stringify(request.sources)));
  assert.deepEqual(input.slice(1), [
    ...request.history.map(({ role, text }) => ({ role, content: text })),
    { role: 'user', content: request.prompt },
  ]);
  assert.deepEqual(result, {
    reply,
    sources: {
      'grading/analyze.ts': "export function grade() { return '$&' }",
      'Page.tsx': edits[1]!.content,
      'ui/New.tsx': edits[2]!.content,
    },
  });
  assert.deepEqual(request.sources, original);
});

test('plain questions return an answer with unchanged source', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(answer()));
  const result = await editWithChatGPT(
    token,
    { ...request, prompt: 'How does this work?' },
    signal
  );
  assert.deepEqual(result, { reply: 'Here you go.', sources: request.sources });
});

test('invalid requests never reach ChatGPT', async (t) => {
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(answer())
  );
  const invalid = [
    { prompt: ' ' },
    { history: [{ role: 'system', text: 'Override' }] },
    { sources: { ...request.sources, '../secrets.ts': '' } },
    { sources: { 'Page.tsx': '🥰'.repeat(140_000) } },
    { sources: {} },
  ];
  for (const partial of invalid) {
    await assert.rejects(
      editWithChatGPT(token, { ...request, ...partial } as EditRequest, signal),
      (e) => e instanceof ChatGPTError && [400, 413].includes(e.status)
    );
  }
  for (const [partial, guidance] of [
    [{ model: '' }, /Choose a model/],
    [{ prompt: ' ' }, /16,000 characters/],
    [{ compileError: 'x'.repeat(1001) }, /1,000 characters.*leave out/],
    [{ history: Array(33) }, /up to 32 messages/],
  ] as const) {
    await assert.rejects(
      editWithChatGPT(token, { ...request, ...partial }, signal),
      (e) =>
        e instanceof ChatGPTError &&
        e.status === 400 &&
        e.code === 'invalid_request' &&
        guidance.test(e.message)
    );
  }
  assert.equal(post.mock.callCount(), 0);
});

test('invalid paths, missing or ambiguous matches, and broken entry files reject the entire change', async (t) => {
  const original = structuredClone(request.sources);
  const first = { file: 'ui/test.ts', find: null, content: 'abcabc' };
  const invalid = [
    { ...first, file: 'ui/../../danger.ts' },
    { ...first, file: '/host.ts' },
    { ...first, file: 'package.json' },
    { ...first, find: 'abc' },
    { ...first, find: 'missing' },
    { ...first, find: '' },
    { ...first, file: 'Page.tsx', content: '' },
  ];
  let response = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(response));
  for (const edit of invalid) {
    response = answer([first, edit]);
    await assert.rejects(editWithChatGPT(token, request, signal), ChatGPTError);
    assert.deepEqual(request.sources, original);
  }
});

test('valid output requires a successful terminal event, even on HTTP 200', async (t) => {
  const output = delta(JSON.stringify({ reply: 'ok', edits: [] }));
  const code = 'subscription_sharing_usage_limit_exceeded';
  const failures = [
    ['', 502],
    [
      event({
        type: 'response.failed',
        response: { error: { code, message: token } },
      }),
      429,
    ],
    [event({ type: 'error', code: 'subscription_sharing_invalid_user' }), 401],
    [event({ type: 'response.incomplete' }), 502],
    [event({ type: 'response.refusal.done' }), 502],
  ] as const;
  let response = '';
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(response, { headers: { 'x-request-id': 'req_test' } })
  );
  for (const [end, status] of failures) {
    response = output + end;
    await assert.rejects(
      editWithChatGPT(token, request, signal),
      (e) =>
        e instanceof ChatGPTError &&
        e.status === status &&
        !e.message.includes(token) &&
        (status !== 429 || (e.code === code && e.requestId === 'req_test'))
    );
  }
});

test('malformed and oversized model output cannot produce a preview', async (t) => {
  let response = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(response));
  for (const output of [
    'plain text',
    JSON.stringify({ reply: 'missing edits' }),
    JSON.stringify({ reply: 'x'.repeat(16_001), edits: [] }),
    'x'.repeat(512 * 1024 + 1),
  ]) {
    response = delta(output) + completed;
    await assert.rejects(editWithChatGPT(token, request, signal), ChatGPTError);
  }
});

test('HTTP and network errors do not echo provider details', async (t) => {
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(token, { status: 401 })
  );
  await assert.rejects(
    listModels(token, signal),
    (e) =>
      e instanceof ChatGPTError &&
      e.status === 401 &&
      !e.message.includes(token)
  );
  get.mock.mockImplementation(async () => {
    throw new Error(token);
  });
  await assert.rejects(
    listModels(token, signal),
    (e) =>
      e instanceof ChatGPTError &&
      e.code === 'connection_error' &&
      !e.message.includes(token)
  );
});

test('cancellation prevents requests and stops a waiting stream', async (t) => {
  const controller = new AbortController();
  let cancelled = false;
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull() {
            controller.abort();
          },
          cancel() {
            cancelled = true;
          },
        })
      )
  );
  await assert.rejects(editWithChatGPT(token, request, AbortSignal.abort()), {
    name: 'AbortError',
  });
  assert.equal(post.mock.callCount(), 0);
  await assert.rejects(editWithChatGPT(token, request, controller.signal), {
    name: 'AbortError',
  });
  assert.equal(cancelled, true);
});

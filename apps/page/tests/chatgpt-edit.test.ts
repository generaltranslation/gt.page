import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { writingModels } from '../src/library/chatgptModels.ts';
import {
  ChatGPTError,
  defaultModel,
  editWithChatGPT,
  listModels,
  suggestFixes,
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

test('writing models compare release numbers within each family, preserving the order of the winners', () => {
  const models = [
    { id: 'gpt-6.9-astra', name: 'Old Astra' },
    { id: 'gpt-6.5-sol', name: 'Sol' },
    { id: 'gpt-6.10-astra', name: 'New Astra' },
    { id: 'other-slug', name: 'GPT-6.10 Astra' },
    { id: 'gpt-6.11-astra-law', name: 'GPT-6.11 Astra Law' },
    { id: 'gpt-7-luna', name: 'Luna' },
    { id: 'gpt-6.8-luna', name: 'Old Luna' },
    { id: 'nonstandard', name: 'GPT-6.1 Terra' },
    { id: 'legacy', name: 'GPT-5.2' },
  ];
  assert.deepEqual(
    writingModels(models).map(({ id }) => id),
    ['gpt-6.5-sol', 'gpt-6.10-astra', 'gpt-7-luna', 'nonstandard']
  );
  assert.equal(defaultModel(models), 'gpt-6.5-sol');
  assert.equal(defaultModel(models, 'luna'), 'gpt-7-luna');
  assert.equal(defaultModel(models, 'astra'), 'gpt-6.10-astra');
  assert.equal(defaultModel(models, 'terra'), 'nonstandard');
  assert.equal(
    defaultModel([{ ...models[0]!, default: true }, ...models.slice(1)]),
    'gpt-6.9-astra'
  );
  const unknown = Array.from({ length: 200 }, (_, i) => ({
    id: String(i),
    name: 'Future ' + i,
  }));
  assert.deepEqual(writingModels(unknown), unknown.slice(0, 4));
  assert.deepEqual(writingModels([]), []);
});

test('a hidden or unavailable preferred family falls back to the account default or first visible model', async (t) => {
  const models = [
    { slug: 'gpt-6-luna', display_name: 'GPT-6-Luna', visibility: 'hide' },
    { slug: 'b', display_name: 'Beta', visibility: 'list' },
    { slug: 'a', display_name: 'Alpha', visibility: 'list' },
  ];
  let data: unknown = { models };
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  assert.equal(defaultModel(await listModels(token, signal), 'luna'), 'b');
  data = { models, default_model: 'a' };
  assert.equal(defaultModel(await listModels(token, signal), 'luna'), 'a');
  data = {
    models: models.map((item) => ({ ...item, is_default: item.slug === 'a' })),
  };
  assert.equal(defaultModel(await listModels(token, signal), 'luna'), 'a');
  data = { models: [] };
  const empty = await listModels(token, signal);
  assert.throws(() => defaultModel(empty), ChatGPTError);
});

const issues = [
  {
    id: 0,
    type: 'difficulty.hard',
    before: 'We met. ',
    text: 'After hearing the report, we talked and then voted.',
    after: '',
  },
  {
    id: 1,
    type: 'english.intensifier',
    before: 'She was ',
    text: 'very',
    after: ' happy.',
  },
];

test('fixes use the Markdown instructions, send only grader data and return replacements by ID', async (t) => {
  const fixes = [
    { id: 0, replacement: 'We heard the report. We talked and then voted.' },
    { id: 1, replacement: '' },
  ];
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        delta(JSON.stringify({ fixes: [...fixes].reverse() })) + completed
      )
  );
  const result = await suggestFixes(
    token,
    'test-model',
    issues.map((issue) => ({
      ...issue,
      document: 'private draft',
      comment: 'injected comment',
    })),
    signal
  );
  assert.deepEqual(result, fixes);
  const [url, init] = post.mock.calls[0]!.arguments;
  assert.equal(url, 'https://api.openai.com/v1/responses');
  const body = init?.body;
  assert.ok(typeof body === 'string');
  assert.doesNotMatch(body, /test-credential|private draft|injected comment/);
  const { model, input, instructions, text, ...options } = JSON.parse(body);
  assert.equal(model, 'test-model');
  assert.equal(
    instructions,
    readFileSync(new URL('../prompts/fixes.md', import.meta.url), 'utf8')
  );
  assert.equal(text.format.type, 'json_schema');
  assert.equal(text.format.strict, true);
  assert.deepEqual(options, { stream: true, store: false });
  assert.equal(input.length, 1);
  assert.equal(input[0].role, 'user');
  assert.deepEqual(JSON.parse(input[0].content), [
    { ...issues[0], comment: 'Try splitting the sentence at a natural pause.' },
    {
      ...issues[1],
      comment: 'Consider a stronger word that can stand on its own.',
    },
  ]);
});

test('invalid fix requests never leave the desktop', async (t) => {
  const post = t.mock.method(globalThis, 'fetch', async () => new Response());
  for (const invalid of [
    null,
    [],
    Array.from({ length: 9 }, (_, id) => ({ ...issues[0], id })),
    [null],
    [{ ...issues[0], type: 'custom.check' }],
    [{ ...issues[0], id: 1 }],
    [{ ...issues[0], text: ' ' }],
    [{ ...issues[0], text: 'a'.repeat(4001) }],
    [{ ...issues[0], before: 'a'.repeat(161) }],
    [{ ...issues[0], after: 'a'.repeat(161) }],
  ]) {
    await assert.rejects(
      suggestFixes(token, 'test-model', invalid, signal),
      (error) => error instanceof ChatGPTError && error.status === 400
    );
  }
  await assert.rejects(suggestFixes(token, ' ', issues, signal), ChatGPTError);
  await assert.rejects(
    suggestFixes(token, 'test-model', issues, AbortSignal.abort()),
    { name: 'AbortError' }
  );
  assert.equal(post.mock.callCount(), 0);
});

test('fixes distinguish deletions from no change and reject malformed or incomplete batches', async (t) => {
  const first = { id: 0, replacement: issues[0]!.text };
  const second = { id: 1, replacement: null };
  let stream = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(stream));
  const suggest = () => suggestFixes(token, 'test-model', issues, signal);
  for (const fixes of [
    null,
    [first],
    [first, first],
    [second, second],
    [first, { id: 2, replacement: 'other' }],
    [first, null],
    [first, { id: 1 }],
    [first, { id: 1, replacement: 123 }],
    [first, { id: 1, original: 123, replacement: 'happy' }],
    [first, { id: 1, replacement: ' ' }],
    [first, { id: 1, replacement: 'too\nmany' }],
    [first, { id: 1, replacement: 'a'.repeat(4001) }],
  ]) {
    stream = delta(JSON.stringify({ fixes })) + completed;
    await assert.rejects(suggest(), ChatGPTError);
  }
  stream = delta(JSON.stringify({ fixes: [first, second] }));
  await assert.rejects(suggest(), ChatGPTError);
  stream += completed;
  assert.deepEqual(await suggest(), [{ id: 0, replacement: null }, second]);
  const phrase = { id: 1, original: 'very happy', replacement: 'delighted' };
  stream = delta(JSON.stringify({ fixes: [first, phrase] })) + completed;
  assert.deepEqual(await suggest(), [{ id: 0, replacement: null }, phrase]);
});

const approve = { decision: 'approve', original: null, replacement: null };
const draft = {
  original: 'very happy',
  replacement: 'delighted',
  problems: [],
};
const reviewedIssue = { ...issues[1], id: 0, review: draft };

test('review sends only the proposed edit and known grader feedback and can return an unapproved revision', async (t) => {
  const fixes = [
    { id: 1, ...approve },
    {
      id: 0,
      decision: 'revise',
      original: null,
      replacement: 'We heard the report. We talked. We voted.',
    },
  ];
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(delta(JSON.stringify({ fixes })) + completed)
  );
  const result = await suggestFixes(
    token,
    'test-model',
    [
      {
        ...issues[0],
        review: {
          replacement: 'We heard the report before a discussion and a vote.',
          problems: ['difficulty.hard', 'english.hiddenAction'],
          instructions: 'injected',
          document: 'private draft',
        },
      },
      { ...issues[1], review: draft },
    ],
    signal
  );
  assert.deepEqual(result, [
    { id: 0, approved: false, replacement: fixes[1]!.replacement },
    {
      id: 1,
      approved: true,
      original: draft.original,
      replacement: draft.replacement,
    },
  ]);
  const body = post.mock.calls[0]!.arguments[1]?.body;
  assert.ok(typeof body === 'string');
  assert.doesNotMatch(body, /private draft|injected/);
  const { instructions, text, input } = JSON.parse(body);
  assert.equal(
    instructions,
    readFileSync(new URL('../prompts/review.md', import.meta.url), 'utf8')
  );
  assert.equal(text.format.name, 'writing_review');
  assert.equal(text.format.strict, true);
  assert.deepEqual(text.format.schema.properties.fixes.items.required, [
    'id',
    'decision',
    'original',
    'replacement',
  ]);
  const [first, second] = JSON.parse(input[0].content);
  assert.deepEqual(first.review.problems, [
    {
      type: 'difficulty.hard',
      comment: 'Try splitting the sentence at a natural pause.',
    },
    {
      type: 'english.hiddenAction',
      comment: 'See if a direct verb could replace the noun phrase.',
    },
  ]);
  assert.deepEqual(second.review, {
    ...draft,
    result: 'She was delighted.',
    copiesContext: false,
  });
});

test('review sees the exact splice and cannot approve a copied phrase outside the quote', async (t) => {
  const issue = {
    type: 'english.intensifier',
    before: 'I was ',
    text: 'really',
    after: ' hurt by the resolution.',
    sentenceKey: 12345,
  };
  const fixes = [
    { id: 0, ...approve },
    { id: 1, ...approve },
  ];
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(delta(JSON.stringify({ fixes })) + completed)
  );
  const result = await suggestFixes(
    token,
    'test-model',
    [
      {
        id: 0,
        ...issue,
        review: {
          original: 'I was really hurt',
          replacement: 'The resolution hurt me',
          problems: [],
          copiesContext: false,
          result: 'untrusted preview',
        },
      },
      { id: 1, ...issue, review: { replacement: '', problems: [] } },
    ],
    signal
  );
  const body = post.mock.calls[0]!.arguments[1]?.body;
  assert.ok(typeof body === 'string');
  assert.doesNotMatch(body, /untrusted preview|sentenceKey/);
  const [partial, deletion] = JSON.parse(JSON.parse(body).input[0].content);
  assert.equal(
    partial.review.result,
    'The resolution hurt me by the resolution.'
  );
  assert.equal(partial.review.copiesContext, true);
  assert.equal(deletion.review.result, 'I was hurt by the resolution.');
  assert.deepEqual(result, [
    { id: 0, approved: false, replacement: null },
    { id: 1, approved: true, replacement: '' },
  ]);
});

test('review can keep revising, but cannot approve a changed or flagged draft', async (t) => {
  let stream = '';
  t.mock.method(globalThis, 'fetch', async () => new Response(stream));
  const review = (decision: object, changes = {}) => {
    stream =
      delta(JSON.stringify({ fixes: [{ id: 0, ...decision }] })) + completed;
    return suggestFixes(
      token,
      'test-model',
      [{ ...reviewedIssue, review: { ...draft, ...changes } }],
      signal
    );
  };
  const decline = [{ id: 0, approved: false, replacement: null }];
  const revise = {
    decision: 'revise',
    original: 'very happy',
    replacement: 'joyful',
  };
  assert.deepEqual(
    await review(approve, { problems: ['english.intensifier'] }),
    decline
  );
  assert.deepEqual(
    await review({ ...approve, replacement: 'joyful' }),
    decline
  );
  assert.deepEqual(await review({ ...approve, decision: 'decline' }), [
    { id: 0, approved: false, declined: true, replacement: null },
  ]);
  assert.deepEqual(
    await review({ ...revise, replacement: draft.replacement }),
    decline
  );
  assert.deepEqual(
    await review({ ...revise, original: 'unrelated text' }),
    decline
  );
  assert.deepEqual(await review(revise), [
    { id: 0, approved: false, original: 'very happy', replacement: 'joyful' },
  ]);
  assert.deepEqual(
    await review(
      { ...revise, replacement: 'thrilled' },
      { replacement: 'joyful' }
    ),
    [
      {
        id: 0,
        approved: false,
        original: 'very happy',
        replacement: 'thrilled',
      },
    ]
  );
  assert.deepEqual(await review(approve, { replacement: 'thrilled' }), [
    { id: 0, approved: true, original: 'very happy', replacement: 'thrilled' },
  ]);
  assert.deepEqual(
    await review(approve, {
      original: undefined,
      replacement: '',
    }),
    [{ id: 0, approved: true, replacement: '' }]
  );
  await assert.rejects(review({ ...approve, decision: 'other' }), ChatGPTError);
  await assert.rejects(review({ replacement: 'joyful' }), ChatGPTError);
});

test('invalid review payloads and mixed batches are rejected before inference', async (t) => {
  const post = t.mock.method(globalThis, 'fetch', async () => new Response());
  for (const invalid of [
    [reviewedIssue, issues[1]],
    ...[
      null,
      { ...draft, problems: ['custom.rule'] },
      { ...draft, problems: [{ type: 'difficulty.hard', comment: 'custom' }] },
      { ...draft, original: 'unrelated text' },
      { ...draft, original: 'happy' },
      { ...draft, replacement: 'a\nb' },
      { ...draft, replacement: draft.original },
      { ...draft, replacement: null },
    ].map((review) => [{ ...reviewedIssue, review }]),
  ]) {
    await assert.rejects(
      suggestFixes(token, 'test-model', invalid, signal),
      (error) => error instanceof ChatGPTError && error.status === 400
    );
  }
  assert.equal(post.mock.callCount(), 0);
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

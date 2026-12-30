import assert from 'node:assert/strict';
import test from 'node:test';
import { askCompatible, compatibleEndpoint } from '../src/remix/compatible.ts';

const base = 'https://models.example.org/openai/v1';
const key = 'private-key';
const request: Parameters<typeof askCompatible>[2] = {
  model: 'vendor/test:latest',
  instructions: 'Edit the editor source.',
  schema: { type: 'object' },
  messages: [
    { role: 'user', content: 'Make it blue' },
    { role: 'assistant', content: 'Which bit?' },
    { role: 'user', content: 'Headings' },
  ],
};
const signal = new AbortController().signal;
const proposal = { reply: 'Blue 🖋', edits: [] };
function completion(content: string, finish_reason = 'stop') {
  return { choices: [{ message: { content }, finish_reason }] };
}

test('compatible API URLs preserve gateway paths and limit HTTP to loopback', () => {
  for (const suffix of ['', '/', '/chat/completions/', '/chat/completions'])
    assert.equal(compatibleEndpoint(base + suffix), base + '/chat/completions');
  for (const host of ['localhost', '[::1]', '127.0.0.1']) {
    const local = 'http://' + host + ':11434/v1';
    assert.equal(compatibleEndpoint(local + '/'), local + '/chat/completions');
  }
  for (const url of [
    'models.example.org',
    'http://models.example.org',
    'http://localhost.example.org',
    'http://127.0.0.1.example.org',
    'http://192.168.1.1',
    'ftp://localhost/',
    'https://name:secret@models.example.org',
    'https://@models.example.org',
    'https://localhost\\@models.example.org',
    'https:///models.example.org',
    'https://invalid host',
    base + '?token=secret',
    base + '#',
    base + '?',
  ])
    assert.throws(
      () => compatibleEndpoint(url),
      /^Error: gt.page can’t use this API address\. Enter an HTTPS API base URL/
    );
});

test('sends only the approved fields to the selected service and parses split Unicode', async (t) => {
  const payload = JSON.stringify(completion(JSON.stringify(proposal)));
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const byte of new TextEncoder().encode(payload))
              controller.enqueue(Uint8Array.of(byte));
            controller.close();
          },
        })
      )
  );
  const input = { ...request, document: 'private draft' };
  assert.deepEqual(await askCompatible(base, key, input, signal), proposal);
  assert.equal(post.mock.callCount(), 1);
  const [url, init] = post.mock.calls[0]!.arguments;
  assert.equal(url, base + '/chat/completions');
  assert.equal(init?.method, 'POST');
  assert.equal(init?.mode, 'cors');
  assert.equal(init?.redirect, 'error');
  assert.equal(init?.credentials, 'omit');
  assert.equal(init?.referrerPolicy, 'no-referrer');
  assert.equal(init?.cache, 'no-store');
  assert.equal(init?.signal, signal);
  assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + key);
  const body = init.body;
  assert.ok(typeof body === 'string');
  assert.doesNotMatch(body, /private-key|private draft/);
  const { messages, ...options } = JSON.parse(body);
  assert.deepEqual(options, { model: request.model, stream: false });
  assert.equal(messages[0].role, 'system');
  assert.ok(messages[0].content.includes(request.instructions));
  assert.ok(messages[0].content.includes(JSON.stringify(request.schema)));
  assert.deepEqual(messages.slice(1), request.messages);
});

test('loopback models can omit authorization and return one fenced JSON response', async (t) => {
  const response = completion(
    '```json\r\n' + JSON.stringify(proposal) + '\r\n```'
  );
  const post = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(response)
  );
  assert.deepEqual(
    await askCompatible('http://localhost:11434/v1', '', request, signal),
    proposal
  );
  assert.ok(
    !new Headers(post.mock.calls[0]!.arguments[1]?.headers).has('Authorization')
  );
});

test('rejects partial output, mixed prose, provider errors and leaked network details without retrying', async (t) => {
  const text = JSON.stringify(proposal);
  const replies = [
    Response.json(completion(text, 'length')),
    Response.json(completion('Here is your edit: ' + text)),
    Response.json(completion('```\n{}\n```\n```\n{}\n```')),
    Response.json(completion(key)),
    Response.json({ choices: [] }),
    new Response(key),
    new Response(key, { status: 401 }),
    new Response(key, { status: 429 }),
    new Response(key, { status: 502 }),
  ];
  const count = replies.length + 1;
  const post = t.mock.method(globalThis, 'fetch', async () => {
    const result = replies.shift();
    if (!result) throw new TypeError(key);
    return result;
  });
  for (let i = 0; i < count; i++) {
    await assert.rejects(
      askCompatible(base, key, request, signal),
      (e) => e instanceof Error && !e.message.includes(key)
    );
    assert.equal(post.mock.callCount(), i + 1);
  }
});

test('cancellation stops the stream and limits apply without Content-Length', async (t) => {
  const controller = new AbortController();
  let cancelled = 0;
  const post = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull(stream) {
            if (!cancelled) stream.enqueue(new Uint8Array(1024 * 1024));
            else controller.abort();
          },
          cancel() {
            cancelled++;
          },
        })
      )
  );
  await assert.rejects(askCompatible(base, key, request, AbortSignal.abort()), {
    name: 'AbortError',
  });
  await assert.rejects(
    askCompatible(base, key + '\nmalformed', request, signal)
  );
  await assert.rejects(
    askCompatible('http://public.example.org/', key, request, signal)
  );
  assert.equal(post.mock.callCount(), 0);
  await assert.rejects(askCompatible(base, key, request, signal), /too large/);
  assert.equal(cancelled, 1);
  await assert.rejects(askCompatible(base, key, request, controller.signal), {
    name: 'AbortError',
  });
  assert.equal(cancelled, 2);
});

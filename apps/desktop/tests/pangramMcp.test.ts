import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { checkPangram } from '../src/pangramMcp.ts';
import { resource } from '../src/pangramAuth.ts';

const text = 'Our first paragraph. This passage was flagged.';
const quote = 'This passage was flagged.';
const result = {
  text,
  stage: 'STAGE_SUCCESS',
  windows: [
    {
      text: quote,
      label: 'AI-Generated',
      start_index: text.indexOf(quote),
      end_index: text.length,
    },
  ],
};
const signal = new AbortController().signal;
function fixture(
  t: TestContext,
  answer: (id: number, args: Record<string, unknown>) => Response,
  tools: unknown[] = [
    {
      name: 'check_for_ai',
      inputSchema: {
        properties: {
          text: {},
          include_segments: {},
          model: {},
          task_id: {},
        },
      },
    },
  ]
) {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, resource);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    const h = new Headers(init.headers);
    assert.equal(h.get('authorization'), 'Bearer synthetic');
    const { id, method, params } = JSON.parse(String(init.body));
    calls.push(method);
    if (method === 'initialize') {
      return Response.json(
        {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-06-18',
            capabilities: { tools: {} },
          },
        },
        { headers: { 'Mcp-Session-Id': 'session' } }
      );
    }
    assert.equal(h.get('mcp-session-id'), 'session');
    assert.equal(h.get('mcp-protocol-version'), '2025-06-18');
    if (method === 'notifications/initialized') {
      assert.equal(id, undefined);
      return new Response(null, { status: 202 });
    }
    if (method === 'tools/list')
      return Response.json({ jsonrpc: '2.0', id, result: { tools } });
    assert.equal(method, 'tools/call');
    assert.equal(params.name, 'check_for_ai');
    assert.deepEqual(params.arguments, {
      ...(calls.filter((method) => method === 'tools/call').length > 1 &&
      params.arguments.task_id
        ? { task_id: 'task-1' }
        : { text }),
      include_segments: true,
    });
    return answer(id, params.arguments);
  });
  return calls;
}
test('Pangram uses its negotiated session and reads fragmented streamed replies once', async (t) => {
  const calls = fixture(t, (id) => {
    const data = JSON.stringify({
      jsonrpc: '2.0',
      id,
      result: { structuredContent: result },
    });
    const stream = new ReadableStream({
      start(controller) {
        for (const part of [
          ': ping\r\n\r\n',
          'data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\n',
          'event: message\ndata: ',
          data.slice(0, 10),
          data.slice(10),
          '\n',
          '\n',
        ])
          controller.enqueue(new TextEncoder().encode(part));
      },
    });
    return new Response(stream, {
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    });
  });
  assert.deepEqual(await checkPangram('synthetic', text, signal), [
    { start: text.indexOf(quote), end: text.length },
  ]);
  assert.deepEqual(calls, [
    'initialize',
    'notifications/initialized',
    'tools/list',
    'tools/call',
  ]);
});

test('JSON content is parsed without treating tool prose as findings', async (t) => {
  fixture(t, (id) =>
    Response.json({
      jsonrpc: '2.0',
      id,
      result: {
        content: [
          { type: 'text', text: 'Summary' },
          { type: 'text', text: JSON.stringify(result) },
        ],
      },
    })
  );
  assert.equal((await checkPangram('synthetic', text, signal)).length, 1);
});
test('account errors and incomplete data never leak the remote response or retry a billed scan', async (t) => {
  const replies = [
    [401, 'expired'],
    [402, 'credits'],
    [403, 'access'],
    [429, 'limit'],
    [503, 'failed'],
  ] as const;
  let index = 0;
  const calls = fixture(t, (id) => {
    const status = replies[index++]?.[0];
    if (status) return new Response('sensitive text', { status });
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: { structuredContent: { fraction_ai: 1 } },
    });
  });
  for (const [, code] of replies)
    await assert.rejects(checkPangram('synthetic', text, signal), {
      message: code,
      code,
    });
  await assert.rejects(checkPangram('synthetic', text, signal), {
    code: 'unverified',
  });
  assert.equal(
    calls.filter((method) => method === 'tools/call').length,
    replies.length + 1
  );
});
test('unavailable detectors and cancellation never send the document', async (t) => {
  const calls = fixture(t, () => assert.fail(), [{ name: 'other_tool' }]);
  await assert.rejects(checkPangram('synthetic', text, AbortSignal.abort()), {
    name: 'AbortError',
  });
  await assert.rejects(checkPangram('synthetic', text, signal), {
    code: 'access',
  });
  assert.ok(!calls.includes('tools/call'));
});

test('on a pending analysis poll only the task ID with no new text submission', async (t) => {
  const requests: Record<string, unknown>[] = [];
  fixture(t, (id, args) => {
    requests.push(args);
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: {
        structuredContent:
          requests.length === 1
            ? { task_id: 'task-1', stage: 'STAGE_PREPROCESSING', windows: [] }
            : result,
      },
    });
  });
  const matches = await checkPangram('synthetic', text, signal);
  assert.equal(matches.length, 1);
  assert.deepEqual(requests, [
    { text, include_segments: true },
    { task_id: 'task-1', include_segments: true },
  ]);
});

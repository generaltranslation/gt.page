import assert from 'node:assert/strict';
import dns from 'node:dns';
import { EventEmitter } from 'node:events';
import https, { type RequestOptions } from 'node:https';
import { Readable } from 'node:stream';
import test from 'node:test';
import { downloadMarkdown } from '../src/library/markdownDownload.server.ts';

const origin = 'https://gt.page';
const file = 'https://docs.example.org/Guide%20one.mdx';

function post(url: unknown, sender = origin, signal?: AbortSignal) {
  return new Request(origin + '/markdown', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: sender },
    body: JSON.stringify({ url }),
    signal,
  });
}

test('the server retry only accepts same-origin requests for canonical HTTPS Markdown files', async (t) => {
  const get = t.mock.method(https, 'get', () => assert.fail());
  assert.equal(
    (await downloadMarkdown(post(file, 'https://other.example'))).status,
    403
  );
  for (const value of [
    undefined,
    file + '?token=secret',
    file + '#heading',
    file.replace('https:', 'http:'),
    file.replace('https://', 'https://user:pass@'),
    file.replace('.mdx', ''),
    ...[
      'docs.example.org:444',
      'localhost',
      '127.0.0.1',
      '2130706433',
      '8.8.8.8',
      '[::1]',
    ].map((host) => file.replace('docs.example.org', host)),
  ])
    assert.equal((await downloadMarkdown(post(value))).status, 400);
  assert.ok(
    !(await downloadMarkdown(post(file, origin, AbortSignal.abort()))).ok
  );
  assert.equal(get.mock.callCount(), 0);
});

test('the socket lookup rejects nonpublic answers and pins a single public address', async (t) => {
  const get = t.mock.method(https, 'get', () => {
    throw new Error('unavailable');
  });
  assert.equal((await downloadMarkdown(post(file))).status, 502);
  const [url, options] = get.mock.calls[0]!.arguments;
  assert.equal(String(url), file);
  assert.ok(options?.lookup);
  const { lookup } = options;
  assert.equal(options.family, 4);
  assert.equal(options.agent, false);
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(Object.keys(options.headers ?? {}), ['Accept']);
  let address = '';
  const resolve = t.mock.method(
    dns,
    'lookup',
    (_: string, family: number, done: (error: null, ip: string) => void) => {
      assert.equal(family, 4);
      done(null, address);
    }
  );
  for (address of [
    '127.0.0.1',
    '10.0.0.8',
    '172.18.1.1',
    '192.168.0.5',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '225.1.2.3',
    '::1',
    '::ffff:127.0.0.1',
    '8.8.8.8',
  ]) {
    resolve.mock.resetCalls();
    const done = t.mock.fn();
    lookup('docs.example.org', {}, done);
    assert.equal(resolve.mock.callCount(), 1);
    assert.equal(done.mock.callCount(), 1);
    const args = done.mock.calls[0]!.arguments;
    if (address === '8.8.8.8') assert.deepEqual(args, [null, address, 4]);
    else assert.ok(args[0] instanceof Error);
  }
});

test('the retry returns only bounded Markdown text without upstream headers or redirects', async (t) => {
  const text = '# Guide\n\n<Note />\n';
  let statusCode = 200;
  const headers: Record<string, string> = {
    'content-type': 'text/markdown',
    'set-cookie': 'untrusted',
    location: 'https://example.org/redirect.md',
  };
  const get = t.mock.method(
    https,
    'get',
    (
      _: URL,
      _options: RequestOptions,
      receive: (response: Readable) => void
    ) => {
      receive(
        Object.assign(Readable.from([Buffer.from(text)]), {
          statusCode,
          headers,
        })
      );
      return new EventEmitter();
    }
  );
  const result = await downloadMarkdown(post(file));
  assert.equal(result.status, 200);
  assert.equal(await result.text(), text);
  assert.match(result.headers.get('content-type') ?? '', /^text\/plain/);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(result.headers.get('set-cookie'), null);
  assert.equal(result.headers.get('location'), null);
  statusCode = 302;
  assert.equal((await downloadMarkdown(post(file))).status, 502);
  assert.equal(get.mock.callCount(), 2);
  statusCode = 200;
  headers['content-type'] = 'text/html';
  assert.equal((await downloadMarkdown(post(file))).status, 502);
  headers['content-type'] = 'text/plain';
  headers['content-length'] = '9000000';
  assert.equal((await downloadMarkdown(post(file))).status, 413);
});

test('canceling the retry closes the upstream stream without returning partial text', async (t) => {
  const controller = new AbortController();
  const stream = new Readable({
    read() {
      this.push(Buffer.from('# Partial'));
      controller.abort();
    },
  });
  t.mock.method(
    https,
    'get',
    (
      _: URL,
      _options: RequestOptions,
      receive: (response: Readable) => void
    ) => {
      receive(Object.assign(stream, { statusCode: 200, headers: {} }));
      return new EventEmitter();
    }
  );
  const result = await downloadMarkdown(post(file, origin, controller.signal));
  assert.equal(result.status, 502);
  assert.equal(await result.text(), '');
  assert.equal(stream.destroyed, true);
});

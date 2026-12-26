import assert from 'node:assert/strict';
import test from 'node:test';
import {
  githubFile,
  githubFromPath,
  githubPath,
  readGitHubFile,
} from '../src/library/github.ts';
import { githubErrors } from '../src/library/messages.en-US.ts';

const repo = 'https://github.com/gt-workshop/gt.page';
const raw = 'https://raw.githubusercontent.com/gt-workshop/gt.page';
const file = {
  url: repo + '/blob/main/docs/Guide.md',
  rawUrl: raw + '/main/docs/Guide.md',
  name: 'Guide.md',
};
const signal = new AbortController().signal;

test('the /gh/ shortcut accepts pasted, router-normalized and encoded links', () => {
  const path = '/gh/github.com/gt-workshop/gt.page/blob/main/docs/Guide.md';
  assert.equal(githubPath(file), path);
  for (const url of [
    path,
    '/gh/' + file.url,
    '/gh/' + file.url.replace('://', ':/'),
    '/gh/' + file.rawUrl,
    '/gh/' + encodeURIComponent(file.url + '?plain=1#L20'),
  ])
    assert.deepEqual(githubFromPath(url), file);

  const encoded = file.url.replace('Guide', 'A%20%23%20%2520');
  for (const url of [encoded, encodeURIComponent(encoded)]) {
    const source = githubFromPath('/gh/' + url);
    assert.equal(source?.name, 'A # %20.md');
    assert.equal(source?.url, encoded);
    assert.deepEqual(githubFromPath(githubPath(source)), source);
  }
  for (const url of [
    '/' + file.url,
    '/gh/',
    '/gh/%zz',
    '/gh/https://elsewhere.org/user/repo/blob/main/file.md',
  ])
    assert.equal(githubFromPath(url), undefined);
});

test('GitHub file and raw links share a clean editor URL without queries or line anchors', () => {
  for (const input of [
    file.url,
    '  ' + file.url + '?plain=1#L15-L20\n',
    'github.com/gt-workshop/gt.page/raw/main/docs/Guide.md',
    file.rawUrl + '?token=private',
    'raw.githubusercontent.com/gt-workshop/gt.page/main/docs/Guide.md',
  ])
    assert.deepEqual(githubFile(input), file);
  assert.deepEqual(githubFile(raw + '/refs/heads/main/docs/Guide.md'), {
    ...file,
    rawUrl: raw + '/refs/heads/main/docs/Guide.md',
  });
});

test('slash branches, commits, tags, Unicode and encoded path characters survive normalization', () => {
  for (const ref of ['feature/guide', 'feature%2Fguide']) {
    const suffix = '/feature/guide/docs/Caf%C3%A9%20%23%201%25.MDX';
    const source = githubFile(
      repo + '/blob/' + ref + '/docs/Café%20%23%201%25.MDX'
    );
    assert.deepEqual(source, {
      url: repo + '/blob' + suffix,
      rawUrl: raw + suffix,
      name: 'Café # 1%.MDX',
    });
    assert.deepEqual(githubFile(source.url), source);
  }
  assert.equal(
    githubFile(repo + '/blob/ae123bc/Introduction.markdown')?.rawUrl,
    raw + '/ae123bc/Introduction.markdown'
  );
  assert.equal(
    githubFile(raw + '/refs/tags/v1/g.md')?.url,
    repo + '/blob/v1/g.md'
  );
});

test('ordinary clipboard content, other hosts, credentials and invalid paths cannot trigger a download', () => {
  for (const input of [
    'Read ' + file.url,
    file.url + '\nmore.md',
    file.url + ' and another.md',
    file.url.replace('https:', 'http:'),
    file.url.replace('github.com', 'github.com.evil.test'),
    file.url.replace('github.com', 'github.com:8080'),
    file.url.replace('github.com', 'user@github.com'),
    file.url.replace('github.com', 'github.com@elsewhere.org'),
    file.url.replace('github.com', 'github.com\\@other.test'),
    repo,
    repo + '/tree/main/docs/Guide.md',
    repo + '/blob/Guide.md',
    repo + '/blob/main/docs/Guide.md/extra.txt',
    repo + '/blob/main/docs/Guide.md/../Guide.md',
    repo + '/blob/%2e%2E/Guide.md',
    repo + '/blob/main/docs%2F..%2FGuide.md',
    repo + '/blob/main/docs%5CGuide.md',
    repo + '/blob/main//Guide.md',
    raw + '/main/Guide.md.exe',
    raw + '/main/Guide%00.md',
    raw + '/main/Guide%ff.md',
    raw + '/main/Guide.md#anchor trailing.md',
  ])
    assert.equal(githubFile(input), undefined, input);
});

test('a bounded anonymous raw request opens an editable local document via Markdown import', async (t) => {
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(stream) {
            for (const byte of new TextEncoder().encode(
              '# Café 🌊\n\nHello **world**'
            ))
              stream.enqueue(Uint8Array.of(byte));
            stream.close();
          },
        })
      )
  );
  const draft = await readGitHubFile(file, signal);
  assert.equal(get.mock.callCount(), 1);
  const [url, options] = get.mock.calls[0]!.arguments;
  assert.equal(url, file.rawUrl);
  assert.equal(options?.credentials, 'omit');
  assert.equal(options?.redirect, 'error');
  assert.equal(options?.referrerPolicy, 'no-referrer');
  assert.ok(options?.signal instanceof AbortSignal);
  assert.equal(draft.title, 'Guide');
  assert.equal(draft.githubUrl, file.url);
  assert.equal(draft.content.attrs?.format, 'mdx');
  assert.equal(draft.content.content?.[0]?.type, 'heading');
  assert.equal(draft.content.content?.[0]?.content?.[0]?.text, 'Café 🌊');
  assert.equal(
    draft.content.content?.[1]?.content?.[1]?.marks?.[0]?.type,
    'strong'
  );
});

test('MDX files preserve component source without running it', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<Note value={42} />')
  );
  const mdx = githubFile(repo + '/blob/main/Notes.mdx');
  assert.ok(mdx);
  const draft = await readGitHubFile(mdx, signal);
  assert.equal(draft.title, 'Notes');
  assert.equal(draft.content.content?.[0]?.type, 'mdx_block');
  assert.equal(
    draft.content.content?.[0]?.content?.[0]?.text,
    '<Note value={42} />'
  );
});

test('unavailable, malformed or oversized responses are never opened as drafts', async (t) => {
  const responses: [Response, string][] = [
    [new Response('private details', { status: 404 }), githubErrors.missing],
    [new Response('limited', { status: 429 }), githubErrors.limit],
    [new Response('error', { status: 500 }), githubErrors.unavailable],
    [
      new Response('sign in', { headers: { 'content-type': 'text/html' } }),
      githubErrors.invalid,
    ],
    [new Response('malformed\0'), githubErrors.invalid],
    [new Response(Uint8Array.of(0xff)), githubErrors.invalid],
    [
      new Response('', { headers: { 'content-length': '9000000' } }),
      githubErrors.tooLarge,
    ],
    [new Response('a'.repeat(2 * 1024 * 1024 + 1)), githubErrors.tooLarge],
    [new Response('<Broken>{'), githubErrors.invalid],
  ];
  const mdx = githubFile(repo + '/blob/main/Notes.mdx');
  assert.ok(mdx);
  const get = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Network error with a private URL');
  });
  await assert.rejects(readGitHubFile(mdx, signal), {
    message: githubErrors.unavailable,
  });
  for (const [response, message] of responses) {
    get.mock.mockImplementationOnce(async () => response);
    await assert.rejects(readGitHubFile(mdx, signal), { message });
  }
});

test('forged and aborted requests never fetch, and cancellation interrupts a pending read', async (t) => {
  const controller = new AbortController();
  let canceled = false;
  const get = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          pull() {
            controller.abort();
          },
          cancel() {
            canceled = true;
          },
        })
      )
  );
  await assert.rejects(
    readGitHubFile(
      { ...file, rawUrl: 'https://untrusted.example/Guide.md' },
      signal
    ),
    { message: githubErrors.invalidUrl }
  );
  await assert.rejects(
    readGitHubFile({ ...file, name: 'draft.json' }, signal),
    { message: githubErrors.invalidUrl }
  );
  await assert.rejects(
    readGitHubFile({ ...file, url: repo + '/blob/main/other.md' }, signal),
    { message: githubErrors.invalidUrl }
  );
  await assert.rejects(readGitHubFile(file, AbortSignal.abort()), {
    name: 'AbortError',
  });
  assert.equal(get.mock.callCount(), 0);
  await assert.rejects(readGitHubFile(file, controller.signal), {
    name: 'AbortError',
  });
  assert.ok(canceled);
});

test('a stalled request reports a timeout and never creates a partial draft', async (t) => {
  const timeout = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
  t.mock.method(globalThis, 'fetch', async () => {
    const response = new Response(
      new ReadableStream({
        pull() {
          timeout.abort();
        },
      })
    );
    return response;
  });
  await assert.rejects(readGitHubFile(file, signal), {
    message: githubErrors.timeout,
  });
});

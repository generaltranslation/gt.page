import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { GoogleClient, GoogleError } from '../src/library/googleClient.ts';

const config = { clientId: 'client', apiKey: 'public-key', appId: '123' };
const mime = 'application/vnd.google-apps.document';
const scope = 'https://www.googleapis.com/auth/drive.file';
const file = 'example_doc-1';
const token = { access_token: 'temporary', expires_in: '3600' };

function setup(t: TestContext) {
  const authorize = t.mock.fn(
    (options: {
      client_id: string;
      scope: string;
      prompt: string;
      include_granted_scopes: boolean;
      callback(result: typeof token): void;
      error_callback(error: { type: string }): void;
    }) => ({ requestAccessToken: () => options.callback(token) })
  );
  const oauth2 = {
    initTokenClient: authorize,
    hasGrantedAllScopes: () => true,
    revoke: t.mock.fn(
      (_value: string, done: (result: { successful: boolean }) => void) =>
        done({ successful: true })
    ),
  };
  const google = { accounts: { oauth2 } };
  const globals = globalThis as { google?: unknown };
  globals.google = google;
  t.after(() => {
    delete globals.google;
  });
  const queue: (Response | Promise<Response>)[] = [];
  const calls: Request[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (input: string, init: RequestInit) => {
      calls.push(new Request(input, init));
      return await queue.shift();
    }
  );
  return {
    client: new GoogleClient(config),
    google,
    oauth2,
    authorize,
    calls,
    queue,
  };
}

test('Google authorization is opt-in, file-scoped, memory-only and revocable', async (t) => {
  const { client, authorize, oauth2, calls } = setup(t);
  await assert.rejects(
    new GoogleClient({ ...config, appId: '' }).connect(),
    new GoogleError('setup')
  );
  await assert.rejects(client.get(file), new GoogleError('expired'));
  assert.equal(calls.length, 0);
  assert.equal(authorize.mock.callCount(), 0);
  await client.connect();
  assert.equal(client.connected, true);
  const request = authorize.mock.calls[0]!.arguments[0];
  assert.equal(request.client_id, config.clientId);
  assert.equal(request.scope, scope);
  assert.equal(request.prompt, 'select_account');
  assert.equal(request.include_granted_scopes, false);
  assert.doesNotMatch(JSON.stringify(client), /temporary/);
  await client.disconnect();
  assert.equal(oauth2.revoke.mock.calls[0]!.arguments[0], token.access_token);
  assert.equal(client.connected, false);
  oauth2.hasGrantedAllScopes = () => false;
  await assert.rejects(client.connect(), new GoogleError('auth'));
  assert.equal(client.connected, false);
});

test('closing the Google popup leaves the account disconnected and allows a retry', async (t) => {
  const { client, authorize } = setup(t);
  authorize.mock.mockImplementationOnce((options) => ({
    requestAccessToken: () => options.error_callback({ type: 'popup_closed' }),
  }));
  assert.equal(await client.pick(), undefined);
  assert.equal(client.connected, false);
  await client.connect();
  assert.equal(client.connected, true);
});

test('a blocked Google popup can be retried synchronously from a fresh gesture', async (t) => {
  const { authorize } = setup(t);
  const client = new GoogleClient(
    {
      ...config,
      desktopClientId: 'native.apps.googleusercontent.com',
    },
    false
  );
  authorize.mock.mockImplementationOnce((options) => ({
    requestAccessToken: () =>
      options.error_callback({ type: 'popup_failed_to_open' }),
  }));
  const first = client.connect();
  assert.equal(
    authorize.mock.calls[0]?.arguments[0].client_id,
    config.clientId
  );
  await assert.rejects(first, new GoogleError('popup'));
  assert.equal(client.connected, false);
  const retry = client.connect();
  assert.equal(authorize.mock.callCount(), 2);
  assert.ok(await retry);
});

test('cancelling a link ignores a late Google sign-in and allows a new connection', async (t) => {
  const { client, authorize } = setup(t);
  const controller = new AbortController();
  authorize.mock.mockImplementationOnce(() => ({
    requestAccessToken() {},
  }));
  const pending = client.connect(controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  authorize.mock.calls[0]!.arguments[0].callback(token);
  assert.equal(client.connected, false);
  assert.ok(await client.connect());
  assert.equal(client.connected, true);
});

test('one picker action signs in, limits access to Google Docs and reuses the session', async (t) => {
  const { client, google, authorize } = setup(t);
  const Action = { CANCEL: 'cancel', ERROR: 'error', PICKED: 'picked' };
  let selection = {
    action: Action.PICKED,
    docs: [{ id: file, mimeType: mime }],
  };
  const settings: string[] = [];
  const dispose = t.mock.fn();
  const controller = new AbortController();
  class DocsView {
    filter = '';
    setMimeTypes(type: string) {
      this.filter = type;
      return this;
    }
    setFileIds(id: string) {
      this.filter += ' ' + id;
      return this;
    }
  }
  class PickerBuilder {
    callback?: (result: typeof selection) => void;
    addView({ filter }: DocsView) {
      settings.push(filter);
      return this;
    }
    setAppId(id: string) {
      settings.push(id);
      return this;
    }
    setDeveloperKey(key: string) {
      settings.push(key);
      return this;
    }
    setOAuthToken(value: string) {
      settings.push(value);
      return this;
    }
    setCallback(cb: (result: typeof selection) => void) {
      this.callback = cb;
      return this;
    }
    build() {
      return {
        dispose,
        setVisible: () => {
          if (selection.action === 'waiting') controller.abort();
          else this.callback!(selection);
        },
      };
    }
  }
  Object.assign(google, { picker: { Action, DocsView, PickerBuilder } });
  await client.prepare();
  assert.equal(authorize.mock.callCount(), 0);
  const pending = client.pick();
  assert.equal(authorize.mock.callCount(), 1);
  assert.equal(await pending, file);
  assert.deepEqual(settings, [
    mime,
    config.appId,
    config.apiKey,
    token.access_token,
  ]);
  selection = {
    action: Action.PICKED,
    docs: [{ id: file, mimeType: 'text/plain' }],
  };
  await assert.rejects(client.pick(), new GoogleError('file'));
  selection = { action: Action.CANCEL, docs: [] };
  settings.length = 0;
  assert.equal(await client.pick(undefined, file), undefined);
  assert.equal(settings[0], mime + ' ' + file);
  assert.equal(authorize.mock.callCount(), 1);
  assert.equal(dispose.mock.callCount(), 3);
  selection = { action: 'waiting', docs: [] };
  await assert.rejects(client.pick(controller.signal), { name: 'AbortError' });
  assert.equal(dispose.mock.callCount(), 4);
});

test('polling can request just the Docs revision without retrieving the document body', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  queue.push(Response.json({ revisionId: 'r2' }));
  assert.equal(await client.revision(file), 'r2');
  assert.equal(
    calls[0]?.url,
    'https://docs.googleapis.com/v1/documents/' + file + '?fields=revisionId'
  );
});

test('Drive metadata gates editing, exporting and commenting independently on shared drives', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const data = { mimeType: mime, version: '81000000000000000' };
  const capabilities = { canEdit: true, canCopy: true };
  queue.push(Response.json({ ...data, capabilities }));
  assert.deepEqual(await client.metadata(file), {
    canEdit: false,
    canCopy: false,
    canComment: false,
    version: data.version,
  });
  const url = new URL(calls[0]!.url);
  assert.equal(url.pathname, '/drive/v3/files/' + file);
  assert.equal(url.searchParams.get('supportsAllDrives'), 'true');
  assert.match(url.searchParams.get('fields')!, /canComment/);
  queue.push(Response.json({ ...data, capabilities: { canComment: true } }));
  assert.deepEqual(await client.metadata(file), {
    canEdit: false,
    canCopy: false,
    canComment: true,
    version: data.version,
  });
  queue.push(
    Response.json({
      ...data,
      capabilities: {
        ...capabilities,
        canModifyContent: true,
        canDownload: true,
        canComment: 'false',
      },
    })
  );
  assert.deepEqual(await client.metadata(file), {
    canEdit: true,
    canCopy: true,
    canComment: false,
    version: data.version,
  });
  queue.push(Response.json({ ...data, trashed: true }));
  await assert.rejects(client.metadata(file), new GoogleError('missing'));
  await assert.rejects(client.metadata('../invalid'), new GoogleError('file'));
  assert.equal(calls.length, 4);
});

test('Google Docs fetches all tabs with inline suggestions, never writes against a preview', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const doc = { documentId: file, revisionId: 'current', tabs: [] };
  const noComments = Response.json({}, { status: 400 });
  const noSuggestions = Response.json({}, { status: 403 });
  queue.push(
    Response.json(doc),
    noComments.clone(),
    Response.json(doc),
    noComments,
    noSuggestions,
    Response.json(doc)
  );
  assert.deepEqual(await client.get(file), doc);
  assert.deepEqual(await client.get(file), doc);
  assert.deepEqual(await client.get(file), { documentId: file, tabs: [] });
  const params = calls.map((r) => new URL(r.url).searchParams);
  assert.equal(
    params[0]!.get('commentsViewMode'),
    'COMMENTS_VIEW_MODE_INCLUDED'
  );
  assert.equal(params[2]!.get('commentsViewMode'), null);
  assert.equal(params[2]!.get('suggestionsViewMode'), 'SUGGESTIONS_INLINE');
  assert.equal(params[5]!.get('suggestionsViewMode'), null);
  assert.ok(params.every((p) => p.get('includeTabsContent') === 'true'));
  assert.ok(
    calls.every((r) => r.cache === 'no-store' && r.credentials === 'omit')
  );
});

test('Drive threads include authorship, quotes and all pages, without deleted or action-only replies', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  queue.push(
    Response.json({
      comments: [
        {
          id: 'thread',
          author: { displayName: 'Ada' },
          createdTime: '2026-10-10T15:00:00Z',
          content: 'Fix?',
          quotedFileContent: { value: 'passage' },
          replies: [
            { id: 'a', content: 'Removed', deleted: true },
            { id: 'b', action: 'resolve' },
            { id: 'c', action: 'reopen', content: '' },
            { id: 'd', author: { me: true }, content: 'Done' },
          ],
        },
        { id: 'deleted', deleted: true },
      ],
      nextPageToken: 'a+b&=',
    }),
    Response.json({ comments: [{ id: 'resolved', resolved: true }] })
  );
  const comments = await client.comments(file);
  assert.deepEqual(comments[0], {
    id: 'thread',
    author: 'Ada',
    mine: false,
    createdTime: '2026-10-10T15:00:00Z',
    text: 'Fix?',
    quote: 'passage',
    resolved: false,
    replies: [
      { id: 'd', mine: true, author: '', createdTime: '', text: 'Done' },
    ],
  });
  assert.equal(comments[1]!.resolved, true);
  const fields = new URL(calls[0]!.url).searchParams.get('fields')!;
  assert.match(
    fields,
    /comments\(id,author\(displayName,me\),content,createdTime/
  );
  assert.match(
    fields,
    /replies\(id,author\(displayName,me\),content,createdTime/
  );
  assert.equal(new URL(calls[1]!.url).searchParams.get('pageToken'), 'a+b&=');
});

test('Drive creates file comments with optional plain-text quotes and returns the created thread', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const created = {
    id: 'thread',
    author: { displayName: 'Ada', me: true },
    content: 'Worth revising?',
  };
  const quotedFileContent = {
    mimeType: 'text/plain',
    value: 'A gentle breeze.',
  };
  queue.push(
    Response.json(created),
    Response.json({ ...created, quotedFileContent })
  );
  const plain = await client.createComment(file, created.content);
  assert.equal(plain.mine, true);
  assert.equal(plain.id, created.id);
  assert.equal(plain.text, created.content);
  assert.equal(plain.quote, '');
  assert.deepEqual(await calls[0]!.json(), { content: created.content });
  const quoted = await client.createComment(
    file,
    created.content,
    quotedFileContent.value
  );
  assert.equal(quoted.quote, quotedFileContent.value);
  assert.deepEqual(await calls[1]!.json(), {
    content: created.content,
    quotedFileContent,
  });
  for (const call of calls) {
    const url = new URL(call.url);
    assert.equal(call.method, 'POST');
    assert.equal(url.pathname, '/drive/v3/files/' + file + '/comments');
    assert.match(url.searchParams.get('fields')!, /quotedFileContent\(value\)/);
  }
});

test('Drive posts replies and actions, edits posts and deletes only the requested message', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const thread =
    'https://www.googleapis.com/drive/v3/files/' +
    file +
    '/comments/doco.topic-1';
  const replies = thread + '/replies';
  const reply = replies + '/doco.reply_2';
  const expected = [
    ['POST', replies + '?fields=id', { content: 'Response' }],
    ['POST', replies + '?fields=id', { action: 'resolve' }],
    ['POST', replies + '?fields=id', { action: 'reopen' }],
    ['PATCH', thread + '?fields=id', { content: 'Revised question' }],
    ['PATCH', reply + '?fields=id', { content: 'Revised reply' }],
    ['DELETE', reply, null],
    ['DELETE', thread, null],
  ];
  queue.push(
    ...Array.from({ length: 5 }, () => Response.json({ id: 'saved' })),
    new Response(null, { status: 204 }),
    Response.json({})
  );
  await client.reply(file, 'doco.topic-1', 'Response');
  await client.setResolved(file, 'doco.topic-1', true);
  await client.setResolved(file, 'doco.topic-1', false);
  await client.editComment(file, 'doco.topic-1', 'Revised question');
  await client.editComment(
    file,
    'doco.topic-1',
    'Revised reply',
    'doco.reply_2'
  );
  await client.deleteComment(file, 'doco.topic-1', 'doco.reply_2');
  await client.deleteComment(file, 'doco.topic-1');
  assert.deepEqual(
    await Promise.all(
      calls.map(async (r) => [r.method, r.url, r.body ? await r.json() : null])
    ),
    expected
  );
});

test('comment writes reject invalid identifiers and empty text, never replaying failed attempts', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  await assert.rejects(
    client.reply(file, '../bad', 'Reply'),
    new GoogleError('file')
  );
  await assert.rejects(
    client.editComment(file, 'thread', 'Edit', 'a?b'),
    new GoogleError('file')
  );
  await assert.rejects(
    client.deleteComment(file, 'thread', ''),
    new GoogleError('file')
  );
  await assert.rejects(
    client.createComment(file, '  '),
    new GoogleError('invalid')
  );
  await assert.rejects(
    client.reply(file, 'thread', '\n'),
    new GoogleError('invalid')
  );
  assert.equal(calls.length, 0);
  queue.push(
    Response.json({}, { status: 403 }),
    Response.json({}, { status: 429 })
  );
  await assert.rejects(
    client.deleteComment(file, 'thread'),
    new GoogleError('denied')
  );
  await assert.rejects(
    client.reply(file, 'thread', 'Reply'),
    new GoogleError('limit')
  );
  assert.equal(calls.length, 2);
});

test('Docs comments require a valid anchored range, the original revision and a saved thread ID', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const range = { tabId: 't.0', startIndex: 3, endIndex: 7 };
  const content = 'What do you think?';
  await assert.rejects(
    client.insertComment(file, '', range, content),
    new GoogleError('conflict')
  );
  await assert.rejects(
    client.insertComment(file, 'r1', { ...range, endIndex: 3 }, content),
    new GoogleError('invalid')
  );
  await assert.rejects(
    client.insertComment(file, 'r1', range, 'é'.repeat(1025)),
    new GoogleError('invalid')
  );
  assert.equal(calls.length, 0);
  const saved = {
    commentUpdateState: 'ALL_SAVED',
    replies: [{ insertComment: { commentThread: { commentId: 'thread-1' } } }],
  };
  queue.push(
    Response.json(saved),
    Response.json({
      ...saved,
      commentUpdateState: 'ALL_FAILED_UNKNOWN_REASON',
    }),
    Response.json({ ...saved, replies: [] }),
    Response.json({ error: { message: 'Stale revision' } }, { status: 400 })
  );
  assert.equal(
    await client.insertComment(file, 'r1', range, content),
    'thread-1'
  );
  assert.equal(
    calls[0]!.url,
    'https://docs.googleapis.com/v1/documents/' + file + ':batchUpdate'
  );
  assert.equal(calls[0]!.method, 'POST');
  assert.deepEqual(await calls[0]!.json(), {
    requests: [{ insertComment: { range, content } }],
    writeControl: { requiredRevisionId: 'r1' },
  });
  await assert.rejects(
    client.insertComment(file, 'r1', range, content),
    new GoogleError('unavailable')
  );
  await assert.rejects(
    client.insertComment(file, 'r1', range, content),
    new GoogleError('unavailable')
  );
  await assert.rejects(
    client.insertComment(file, 'r1', range, content),
    new GoogleError('conflict')
  );
  assert.equal(calls.length, 4);
});

test('writes require the original revision and never replay failed changes', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const requests = [
    { insertText: { text: 'changed', location: { index: 1, tabId: 'first' } } },
  ];
  await assert.rejects(
    client.save(file, '', requests),
    new GoogleError('conflict')
  );
  assert.equal(await client.save(file, 'r1', []), undefined);
  assert.equal(calls.length, 0);
  queue.push(
    Response.json({}),
    Response.json(
      { error: { message: 'Invalid revision ID' } },
      { status: 400 }
    ),
    Response.json({ error: { message: 'Bad range' } }, { status: 400 })
  );
  assert.equal(await client.save(file, 'r1', requests), undefined);
  const write = calls[0]!;
  assert.equal(write.method, 'POST');
  assert.equal(
    write.url,
    'https://docs.googleapis.com/v1/documents/' + file + ':batchUpdate'
  );
  assert.equal(write.headers.get('Authorization'), 'Bearer temporary');
  assert.deepEqual(await write.json(), {
    requests,
    writeControl: { requiredRevisionId: 'r1' },
  });
  await assert.rejects(
    client.save(file, 'r1', requests),
    new GoogleError('conflict')
  );
  await assert.rejects(
    client.save(file, 'r2', requests),
    new GoogleError('invalid')
  );
  assert.equal(calls.length, 3);
});

test('collaborative saves target the original revision and accept only a post-write receipt', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const requests = [{ insertText: { text: 'a', location: { index: 1 } } }];
  await assert.rejects(
    client.save(file, ' ', requests, true),
    new GoogleError('conflict')
  );
  assert.equal(await client.save(file, 'r1', [], true), undefined);
  assert.equal(calls.length, 0);
  queue.push(
    Response.json({
      documentId: file,
      writeControl: { requiredRevisionId: 'r2' },
    }),
    Response.json({
      documentId: file,
      writeControl: { targetRevisionId: 'r2' },
    }),
    Response.json({ documentId: file })
  );
  assert.equal(await client.save(file, 'r1', requests, true), 'r2');
  assert.deepEqual(await calls[0]!.json(), {
    requests,
    writeControl: { targetRevisionId: 'r1' },
  });
  assert.equal(await client.save(file, 'r2', requests, true), undefined);
  assert.equal(await client.save(file, 'r3', requests, false), undefined);
  assert.deepEqual(await calls[2]!.json(), {
    requests,
    writeControl: { requiredRevisionId: 'r3' },
  });
});

test('stale collaborative writes signal conflicts without replaying or weakening the write guard', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const requests = [{ insertText: { text: 'a', location: { index: 1 } } }];
  for (const [error, code] of [
    [{ message: 'The target revision is too old.' }, 'conflict'],
    [
      {
        message: 'Invalid argument',
        details: [
          { fieldViolations: [{ field: 'write_control.target_revision_id' }] },
        ],
      },
      'conflict',
    ],
    [{ message: 'Bad range' }, 'invalid'],
  ] as const) {
    queue.push(Response.json({ error }, { status: 400 }));
    await assert.rejects(
      client.save(file, 'r1', requests, true),
      new GoogleError(code)
    );
  }
  assert.equal(calls.length, 3);
  for (const call of calls)
    assert.deepEqual(await call.json(), {
      requests,
      writeControl: { targetRevisionId: 'r1' },
    });
});

test('save returns only a usable post-write revision for this document', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  const requests = [{ insertText: { text: 'a', location: { index: 1 } } }];
  const revision = 'opaque/ID+with=symbols';
  const writeControl = { requiredRevisionId: revision };
  queue.push(Response.json({ documentId: file, writeControl, replies: [{}] }));
  assert.equal(await client.save(file, 'r1', requests), revision);
  const missing = [
    { documentId: 'different', writeControl },
    { writeControl: { targetRevisionId: 'old' } },
    { writeControl: { requiredRevisionId: 123 } },
    { writeControl: { requiredRevisionId: ' ' } },
    { writeControl: null },
  ];
  for (const result of missing) {
    queue.push(Response.json(result));
    assert.equal(await client.save(file, revision, requests), undefined);
  }
  assert.equal(calls.length, missing.length + 1);
});

test('blocked, stale and expired reads cannot reconnect or leak content to a new session', async (t) => {
  const { client, queue, calls } = setup(t);
  await client.connect();
  let resume!: (r: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    resume = resolve;
  });
  queue.push(Response.json({}, { status: 429 }), delayed);
  await assert.rejects(client.get(file), new GoogleError('limit'));
  const pending = client.get(file);
  await client.disconnect();
  await client.connect();
  resume(Response.json({ documentId: file }));
  await assert.rejects(pending, new GoogleError('expired'));
  assert.equal(client.connected, true);
  queue.push(Response.json({}, { status: 401 }));
  await assert.rejects(client.get(file), new GoogleError('expired'));
  await assert.rejects(client.get(file), new GoogleError('expired'));
  assert.equal(client.connected, false);
  assert.equal(calls.length, 3);
});

test('expiry stops API traffic and a failed revocation still clears the local token', async (t) => {
  const { client, oauth2, calls } = setup(t);
  const start = Date.now();
  await client.connect();
  t.mock.method(Date, 'now', () => start + 3601000);
  assert.equal(client.connected, false);
  await assert.rejects(client.metadata(file), new GoogleError('expired'));
  assert.equal(calls.length, 0);
  await client.connect();
  assert.ok(client.connected);
  oauth2.revoke.mock.mockImplementation((_value, done) =>
    done({ successful: false })
  );
  await assert.rejects(client.disconnect(), new GoogleError('revoke'));
  assert.equal(client.connected, false);
});

test('a late sign-in callback cannot restore a disconnected session', async (t) => {
  const { client, authorize } = setup(t);
  let finish!: () => void;
  authorize.mock.mockImplementation((options) => ({
    requestAccessToken() {
      finish = () => options.callback(token);
    },
  }));
  const pending = client.connect();
  await Promise.resolve();
  await client.disconnect();
  finish();
  await assert.rejects(pending, new GoogleError('auth'));
  assert.equal(client.connected, false);
});

import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  GoogleError,
  type GoogleComment,
} from '../src/library/googleClient.ts';
import {
  GoogleThreads,
  type CommentDraft,
} from '../src/library/googleThreads.ts';
import { googleErrors } from '../src/library/messages.en-US.ts';

const thread: GoogleComment = {
  id: 'doco.123',
  text: 'First message',
  author: 'Guest',
  createdTime: '',
  mine: false,
  resolved: false,
  quote: 'First',
  replies: [],
};
const draft: CommentDraft = {
  kind: 'reply',
  thread: thread.id,
  text: 'Thanks!',
};
function setup(t: TestContext) {
  const client = {
    comments: t.mock.fn(async (_id: string) => [thread]),
    createComment: t.mock.fn(
      async (_id: string, _text: string, _quote?: string) => thread
    ),
    insertComment: t.mock.fn(
      async (_id: string, _revision: string, _range: object, _text: string) =>
        thread.id
    ),
    reply: t.mock.fn(async (_id: string, _thread: string, _text: string) => {}),
    setResolved: t.mock.fn(
      async (_id: string, _thread: string, _resolved: boolean) => {}
    ),
    editComment: t.mock.fn(
      async (_id: string, _thread: string, _text: string, _reply?: string) => {}
    ),
    deleteComment: t.mock.fn(
      async (_id: string, _thread: string, _reply?: string) => {}
    ),
  };
  const changed = t.mock.fn();
  const notes = new GoogleThreads(client, 'file', changed);
  return { client, notes, changed };
}

test('an incoming reply leaves a pending draft intact, resolution invalidates highlights', async (t) => {
  const { notes, client, changed } = setup(t);
  await notes.refresh();
  notes.compose(draft);
  const reply = {
    id: 'doco.456',
    text: 'New reply',
    author: 'Guest',
    createdTime: '',
    mine: false,
  };
  client.comments.mock.mockImplementationOnce(async () => [
    { ...thread, replies: [reply] },
  ]);
  await notes.refresh();
  assert.deepEqual(notes.snapshot().threads![0]?.replies, [reply]);
  assert.equal(notes.snapshot().draft, draft);
  assert.equal(changed.mock.callCount(), 0);
  client.comments.mock.mockImplementationOnce(async () => [
    { ...thread, resolved: true },
  ]);
  await notes.refresh();
  assert.equal(changed.mock.callCount(), 1);
  assert.equal(notes.snapshot().draft, draft);
});

test('a late poll cannot roll back a posted reply and simultaneous submits run once', async (t) => {
  const { notes, client } = setup(t);
  await notes.refresh();
  notes.compose(draft);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  client.comments.mock.mockImplementationOnce(async () => {
    await pending;
    return [];
  });
  const poll = notes.refresh();
  const post = notes.post(draft);
  assert.equal(notes.snapshot().posting, true);
  await notes.post(draft);
  assert.equal(await post, thread.id);
  release();
  await poll;
  assert.equal(client.reply.mock.callCount(), 1);
  assert.deepEqual(client.reply.mock.calls[0]!.arguments, [
    'file',
    thread.id,
    'Thanks!',
  ]);
  assert.deepEqual(notes.snapshot().threads, [thread]);
  assert.equal(notes.snapshot().draft, undefined);
});

test('failed writes keep text, failed readback of a successful write never replays it', async (t) => {
  const { notes, client } = setup(t);
  await notes.refresh();
  notes.compose(draft);
  client.reply.mock.mockImplementationOnce(async () => {
    throw new GoogleError('denied');
  });
  assert.equal(await notes.post(draft), undefined);
  assert.equal(notes.snapshot().draft, draft);
  assert.equal(notes.snapshot().writingError, googleErrors.denied);
  client.comments.mock.mockImplementationOnce(async () => {
    throw new GoogleError('limit');
  });
  assert.equal(await notes.post(draft), thread.id);
  await notes.refresh();
  assert.equal(notes.snapshot().draft, undefined);
  assert.equal(notes.snapshot().readingError, googleErrors.limit);
  assert.equal(client.comments.mock.callCount(), 2);
  await notes.refresh(true);
  assert.equal(notes.snapshot().readingError, undefined);
  assert.equal(client.reply.mock.callCount(), 2);
});

test('selected comments use the captured revision and range, file comments use Drive', async (t) => {
  const { notes, client } = setup(t);
  const range = { tabId: 't.0', startIndex: 5, endIndex: 10 };
  const command: CommentDraft = {
    kind: 'create',
    anchor: { revision: 'r1', range },
    quote: 'First',
    text: 'Question',
  };
  notes.compose(command);
  client.insertComment.mock.mockImplementationOnce(async () => {
    throw new GoogleError('conflict');
  });
  assert.equal(await notes.post(command), undefined);
  assert.equal(notes.snapshot().draft, command);
  assert.equal(client.createComment.mock.callCount(), 0);
  assert.equal(await notes.post(command), thread.id);
  assert.deepEqual(client.insertComment.mock.calls[1]!.arguments, [
    'file',
    'r1',
    range,
    'Question',
  ]);
  await notes.post({ kind: 'create', text: 'File comment' });
  assert.deepEqual(client.createComment.mock.calls[0]!.arguments, [
    'file',
    'File comment',
    undefined,
  ]);
});

test('only authors edit or delete their own messages, including replies to other authors', async (t) => {
  const { notes, client } = setup(t);
  const reply = {
    id: 'doco.456',
    text: 'Old',
    author: 'Me',
    createdTime: '',
    mine: true,
  };
  client.comments.mock.mockImplementation(async () => [
    { ...thread, replies: [reply] },
  ]);
  await notes.refresh();
  await notes.post({ kind: 'delete', thread: thread.id });
  assert.equal(notes.snapshot().writingError, googleErrors.denied);
  assert.equal(client.deleteComment.mock.callCount(), 0);
  await notes.post({
    kind: 'edit',
    thread: thread.id,
    text: 'New',
    reply: reply.id,
  });
  assert.deepEqual(client.editComment.mock.calls[0]!.arguments, [
    'file',
    thread.id,
    'New',
    reply.id,
  ]);
  await notes.post({ kind: 'delete', thread: thread.id, reply: reply.id });
  assert.deepEqual(client.deleteComment.mock.calls[0]!.arguments, [
    'file',
    thread.id,
    reply.id,
  ]);
  await notes.post({ kind: 'resolve', thread: thread.id, resolved: true });
  assert.deepEqual(client.setResolved.mock.calls[0]!.arguments, [
    'file',
    thread.id,
    true,
  ]);
});

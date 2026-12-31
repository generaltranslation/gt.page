import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { schema } from '../src/editor/schema.ts';
import { GoogleError } from '../src/library/googleClient.ts';
import {
  canEdit,
  GoogleSession,
  localTabContent,
} from '../src/library/googleSession.ts';
import { googleErrors, libraryErrors } from '../src/library/errors.ts';

function content(text: string) {
  return {
    type: 'doc',
    attrs: schema.nodes.doc.create().attrs,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  };
}
function tab(tabId: string, text: string) {
  const paragraph = { elements: [{ textRun: { content: text + '\n' } }] };
  const body = {
    content: [{ startIndex: 1, endIndex: 2 + text.length, paragraph }],
  };
  return { tabProperties: { tabId }, documentTab: { body } };
}

// Control the order of I/O completions without sleeps or a real Google account.
function barrier() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

function setup(t: TestContext) {
  const remote = {
    version: '1',
    canEdit: true,
    canComment: true,
    canCopy: true,
    canRename: true,
    text: 'Hello',
    revisionId: 'r1',
  };
  const client = {
    revision: t.mock.fn(async (_id: string) => remote.revisionId),
    metadata: t.mock.fn(async (_id: string) => ({
      version: remote.version,
      canEdit: remote.canEdit,
      canComment: remote.canComment,
      canCopy: remote.canCopy,
      canRename: remote.canRename,
    })),
    get: t.mock.fn(async (documentId: string) => ({
      documentId,
      revisionId: remote.revisionId,
      tabs: [tab('intro', remote.text), tab('other', 'Second')],
    })),
    rename: t.mock.fn(async (_id: string, _title: string) => {}),
    save: t.mock.fn(
      async (
        _id: string,
        _revision: string,
        _requests: object[],
        _collaborative?: boolean
      ): Promise<string | undefined> => undefined
    ),
  };
  const session = new GoogleSession(client);
  const current = () => {
    const { file } = session.snapshot();
    assert.ok(file);
    return file;
  };
  const change = (text: string) => {
    remote.text = text;
    remote.version = '2';
    remote.revisionId = 'r2';
  };
  return { client, session, remote, current, change };
}

test('a Drive rename keeps the live tab and invalidates reads of the earlier title', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one', 'other');
  const saved = current();
  const read = barrier();
  client.get.mock.mockImplementationOnce(async (documentId) => {
    await read.wait;
    return { documentId, revisionId: 'r1', tabs: [tab('other', 'Stale')] };
  });
  const pending = session.refresh(true);
  await Promise.resolve();
  await session.rename('one', 'New title');
  read.release();
  await pending;
  assert.equal(current().doc.title, 'New title');
  assert.equal(current().tab, saved.tab);
  assert.equal(current().doc.revisionId, saved.doc.revisionId);
  assert.deepEqual(client.rename.mock.calls[0]?.arguments, [
    'one',
    'New title',
  ]);
  assert.equal(client.save.mock.callCount(), 0);
});

test('Drive permissions and failed renames protect the previous Google title', async (t) => {
  const { session, client, current, remote } = setup(t);
  await session.open('one');
  const original = current();
  client.rename.mock.mockImplementationOnce(async () => {
    throw new GoogleError('unavailable');
  });
  await assert.rejects(session.rename('one', 'New'), { code: 'unavailable' });
  assert.equal(current(), original);
  assert.ok(!session.snapshot().saving);
  await assert.rejects(session.rename('other', 'New'), { code: 'denied' });
  remote.canRename = false;
  await session.refresh(true);
  await assert.rejects(session.rename('one', 'New'), { code: 'denied' });
  assert.equal(client.rename.mock.callCount(), 1);
});

test('opening a Docs tab link publishes only the requested tab and never falls back when missing', async (t) => {
  const { session, current, client } = setup(t);
  const shown: string[] = [];
  const stop = session.subscribe(() => shown.push(current().tab.id));
  assert.ok(await session.open('one', 'other'));
  assert.deepEqual(shown, ['other']);
  assert.deepEqual(current().tab.content, content('Second'));
  await assert.rejects(session.open('two', 'missing'), {
    code: 'missingTab',
    message: googleErrors.missingTab,
  });
  assert.deepEqual(shown, ['other']);
  assert.equal(current().doc.id, 'one');
  assert.equal(client.save.mock.callCount(), 0);
  stop();
});

test('cancelled Docs links cannot replace the previous document during either read', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  const original = current();
  await assert.rejects(session.open('two', 'other', AbortSignal.abort()), {
    name: 'AbortError',
  });
  assert.equal(client.metadata.mock.callCount(), 1);

  const metadata = new AbortController();
  const loading = session.open('two', 'other', metadata.signal);
  metadata.abort();
  await assert.rejects(loading, { name: 'AbortError' });
  assert.equal(client.get.mock.callCount(), 1);

  const read = new AbortController();
  client.get.mock.mockImplementationOnce(async (documentId) => {
    read.abort();
    return { documentId, revisionId: 'r1', tabs: [tab('other', 'Remote')] };
  });
  await assert.rejects(session.open('three', 'other', read.signal), {
    name: 'AbortError',
  });
  assert.equal(current(), original);
  assert.ok(await session.open('four'));
  assert.equal(current().tab.id, 'intro');
});

test('polls check metadata and update the open tab without writing', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  session.select('other');
  await session.refresh();
  assert.equal(client.get.mock.callCount(), 1);
  change('Edited in Google');
  await session.refresh();
  assert.equal(current().tab.id, 'other');
  assert.equal(current().doc.revisionId, 'r2');
  session.select('intro');
  assert.deepEqual(current().tab.content, content('Edited in Google'));
  assert.equal(client.save.mock.callCount(), 0);
});

test('Docs handles competing rewrites against their original target even if Drive lags', async (t) => {
  const { session, client, current, remote } = setup(t);
  await session.open('one');
  remote.text = 'Changed in Google';
  remote.revisionId = 'r2';
  await session.refresh();
  assert.equal(client.revision.mock.callCount(), 1);
  assert.deepEqual(current().tab.content, content(remote.text));
  await session.refresh();
  assert.equal(client.get.mock.callCount(), 2);
  session.edit(content('Kept locally'));
  remote.text = 'Second change';
  remote.revisionId = 'r3';
  await session.refresh();
  assert.ok(!current().conflict);
  assert.deepEqual(current().draft, content('Kept locally'));
  client.save.mock.mockImplementationOnce(async () => {
    remote.revisionId = 'r4';
    remote.text = 'Google resolved both writes';
    return 'r4';
  });
  await session.save();
  assert.equal(client.save.mock.calls[0]!.arguments[1], 'r2');
  assert.equal(client.save.mock.calls[0]!.arguments[3], true);
  assert.deepEqual(current().tab.content, content(remote.text));
  assert.equal(current().draft, undefined);
});

test('a revision check cannot start a full read after the document closes', async (t) => {
  const { session, client } = setup(t);
  await session.open('one');
  const started = barrier();
  const changed = barrier();
  client.revision.mock.mockImplementationOnce(async () => {
    started.release();
    await changed.wait;
    return 'r2';
  });
  const poll = session.refresh();
  await started.wait;
  session.close();
  changed.release();
  await poll;
  assert.equal(client.get.mock.callCount(), 1);
  assert.equal(session.snapshot().file, undefined);
});

test('a read that finishes after typing rebases the latest keystroke on the new paragraph', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  change('From another author');
  const started = barrier();
  const read = barrier();
  client.get.mock.mockImplementationOnce(async (id) => {
    started.release();
    await read.wait;
    return {
      documentId: id,
      revisionId: 'r2',
      tabs: [tab('intro', 'From another author')],
    };
  });
  const pending = session.refresh();
  await started.wait;
  session.edit(content('Hello!'));
  read.release();
  await pending;
  assert.deepEqual(current().draft, content('From another author!'));
  assert.equal(current().doc.revisionId, 'r2');
  assert.ok(!current().conflict);
  assert.equal(client.save.mock.callCount(), 0);
  assert.equal(session.close(), false);
  assert.equal(await session.open('two'), false);
  session.select('other');
  assert.equal(current().tab.id, 'intro');
  session.discard();
  await session.refresh();
  assert.deepEqual(current().tab.content, content('From another author'));
  assert.equal(current().draft, undefined);
});

test('a closed or replaced file ignores stale reads, including failed ones', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  const first = barrier();
  client.metadata.mock.mockImplementationOnce(async () => {
    await first.wait;
    throw new GoogleError('missing');
  });
  const poll = session.refresh();
  assert.ok(await session.open('two'));
  first.release();
  await poll;
  assert.equal(current().doc.id, 'two');
  assert.equal(session.snapshot().error, undefined);
  const pending = session.refresh(true);
  assert.ok(session.close());
  await pending;
  assert.equal(session.snapshot().file, undefined);
});

test('a background poll cannot cancel an explicit file switch', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  const read = barrier();
  client.metadata.mock.mockImplementationOnce(async () => {
    await read.wait;
    return {
      version: '3',
      canCopy: true,
      canEdit: true,
      canComment: true,
      canRename: true,
    };
  });
  const opening = session.open('two');
  await session.refresh();
  read.release();
  assert.ok(await opening);
  assert.equal(current().doc.id, 'two');
});

test('the selected file must match the response and have both a revision and edit permission', async (t) => {
  const { session, client, remote, current } = setup(t);
  client.get.mock.mockImplementationOnce(async () => ({
    documentId: 'wrong',
    revisionId: 'r1',
    tabs: [tab('intro', 'Private')],
  }));
  await assert.rejects(session.open('one'), {
    code: 'invalidDocument',
    message: googleErrors.invalidDocument,
  });
  assert.equal(session.snapshot().file, undefined);
  remote.canEdit = false;
  await session.open('one');
  assert.equal(canEdit(current()), false);
  session.edit(content('Attempted edit'));
  assert.equal(current().draft, undefined);
  remote.canEdit = true;
  remote.revisionId = '';
  await session.refresh(true);
  assert.equal(canEdit(current()), false);
  session.edit(content('Still not editable'));
  await session.save();
  assert.equal(client.save.mock.callCount(), 0);
});

test('an unchanged revision keeps the draft editable until permissions change', async (t) => {
  const { session, client, remote, current } = setup(t);
  await session.open('one');
  session.edit(content('My draft'));
  remote.version = '2';
  await session.refresh();
  assert.ok(!current().conflict);
  assert.equal(canEdit(current()), true);
  remote.canEdit = false;
  await session.refresh();
  assert.deepEqual(current().draft, content('My draft'));
  assert.equal(canEdit(current()), false);
  await session.save();
  assert.equal(client.save.mock.callCount(), 0);
});

test('an unexpected Google refresh failure hides the raw error and preserves the draft', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  session.edit(content('My draft'));
  client.metadata.mock.mockImplementationOnce(async () => {
    throw new Error('Private response details');
  });
  await session.refresh();
  assert.equal(session.snapshot().offline, googleErrors.unavailable);
  assert.deepEqual(current().draft, content('My draft'));
  await session.refresh(true);
  assert.equal(session.snapshot().offline, undefined);
  assert.deepEqual(current().draft, content('My draft'));
});

test('rate limits pause background polling and a manual retry clears the error', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  client.metadata.mock.mockImplementationOnce(async () => {
    throw new GoogleError('limit');
  });
  await session.refresh();
  assert.equal(session.snapshot().offline, googleErrors.limit);
  change('Returned');
  await session.refresh();
  assert.equal(client.metadata.mock.callCount(), 2);
  await session.refresh(true);
  assert.equal(session.snapshot().offline, undefined);
  assert.deepEqual(current().tab.content, content('Returned'));
});

test('revoked access clears clean files and disables edits and copies of a recovered draft', async (t) => {
  const { session, client, current } = setup(t);
  const deny = async () => {
    throw new GoogleError('denied');
  };
  await session.open('one');
  client.metadata.mock.mockImplementationOnce(deny);
  await session.refresh();
  assert.equal(session.snapshot().file, undefined);
  assert.equal(session.snapshot().error, googleErrors.denied);
  await session.open('one');
  session.edit(content('A draft'));
  client.metadata.mock.mockImplementationOnce(deny);
  await session.refresh();
  assert.deepEqual(current().draft, content('A draft'));
  assert.equal(canEdit(current()), false);
  assert.equal(current().metadata.canCopy, false);
  await session.save();
  assert.equal(client.save.mock.callCount(), 0);
});

test('a pending save pins the tab and revision, suppresses retries and supersedes older polls', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  const poll = session.refresh(true);
  session.edit(content('Hello!'));
  const write = barrier();
  client.save.mock.mockImplementationOnce(async () => {
    await write.wait;
    change('Hello!');
    return 'r2';
  });
  const saving = session.save();
  assert.ok(session.snapshot().saving);
  assert.equal(session.close(true), false);
  session.select('other');
  session.discard();
  session.edit(content('Hello!!'));
  await session.save();
  await poll;
  assert.deepEqual(current().draft, content('Hello!!'));
  assert.equal(client.save.mock.callCount(), 1);
  const [id, revision, requests] = client.save.mock.calls[0]!.arguments;
  assert.equal(id, 'one');
  assert.equal(revision, 'r1');
  assert.deepEqual(requests[0], {
    insertText: { location: { tabId: 'intro', index: 6 }, text: '!' },
  });
  write.release();
  await saving;
  assert.equal(current().doc.revisionId, 'r2');
  assert.deepEqual(current().draft, content('Hello!!'));
  assert.deepEqual(current().tab.content, content('Hello!'));
});

test('a committed write followed by a failed read can only be refreshed, never replayed', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  session.edit(content('Hello!'));
  client.get.mock.mockImplementationOnce(async () => {
    throw new GoogleError('unavailable');
  });
  await session.save();
  assert.equal(session.snapshot().offline, googleErrors.unavailable);
  assert.equal(current().pendingWrite?.confirmed, true);
  assert.equal(canEdit(current()), true);
  assert.equal(current().draft, undefined);
  assert.deepEqual(current().tab.content, content('Hello!'));
  session.edit(content('Hello!!'));
  await session.save();
  assert.equal(client.save.mock.callCount(), 1);
  change('Hello!');
  await session.refresh(true);
  assert.equal(current().pendingWrite, undefined);
  assert.deepEqual(current().draft, content('Hello!!'));
  assert.equal(canEdit(current()), true);
  assert.equal(current().doc.revisionId, 'r2');
  assert.equal(session.snapshot().offline, undefined);
  assert.equal(client.save.mock.callCount(), 1);
});

test('a rejected revision retains unsaved text and blocks a second write', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  session.edit(content('Mine'));
  client.save.mock.mockImplementationOnce(async () => {
    throw new GoogleError('conflict');
  });
  await session.save();
  assert.equal(session.snapshot().error, googleErrors.conflict);
  assert.equal(current().conflict, true);
  assert.deepEqual(current().draft, content('Mine'));
  session.edit(content('Still mine'));
  await session.save();
  assert.equal(client.save.mock.callCount(), 1);
});

test('unsupported content stays available without contacting the write API', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  const draft = { type: 'doc', content: [{ type: 'horizontal_rule' }] };
  session.edit(draft);
  await session.save();
  assert.deepEqual(current().draft, draft);
  assert.equal(session.snapshot().error, libraryErrors.googleUnsupportedEdit);
  assert.equal(client.save.mock.callCount(), 0);
});

test('local copies keep visible text and strip Google image URLs and account-specific IDs', () => {
  const copy = localTabContent({
    type: 'paragraph',
    content: [
      {
        type: 'text',
        text: 'Old',
        marks: [
          { type: 'google_delete', attrs: { id: 'change' } },
          { type: 'google_comment', attrs: { id: 'private-thread' } },
          { type: 'strong' },
        ],
      },
      {
        type: 'google_image',
        attrs: {
          src: 'https://example.invalid/token',
          id: 'image',
          alt: 'Photograph',
        },
      },
      { type: 'google_object', attrs: { id: 'person', label: 'Emma' } },
    ],
  });
  assert.deepEqual(copy.content, [
    {
      type: 'text',
      text: 'Old',
      marks: [{ type: 'strong' }, { type: 'strike' }],
    },
    { type: 'text', text: '[Photograph]' },
    { type: 'text', text: '[Emma]' },
  ]);
});

test('fast probes skip Drive, throttle repeated full reads and pick up permission changes', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 5000 });
  const { client, session, current, remote, change } = setup(t);
  await session.open('one');
  change('First update');
  await session.poll();
  assert.equal(current().doc.revisionId, 'r2');
  assert.equal(client.metadata.mock.callCount(), 1);
  assert.equal(client.get.mock.callCount(), 2);
  t.mock.timers.tick(350);
  await session.poll();
  assert.equal(client.revision.mock.callCount(), 1);
  t.mock.timers.tick(150);
  await session.poll();
  assert.equal(client.revision.mock.callCount(), 2);
  assert.equal(client.get.mock.callCount(), 2);
  remote.canComment = false;
  t.mock.timers.tick(2500);
  await session.poll();
  assert.equal(current().metadata.canComment, false);
  assert.equal(client.metadata.mock.callCount(), 2);
});

test('viewers without a Docs revision follow the Drive file version', async (t) => {
  const { client, session, remote, current } = setup(t);
  remote.canEdit = false;
  remote.revisionId = '';
  await session.open('one');
  await session.poll();
  remote.version = '3';
  remote.text = 'New preview';
  await session.poll();
  assert.equal(client.revision.mock.callCount(), 0);
  assert.equal(client.get.mock.callCount(), 2);
  assert.deepEqual(current().tab.content, content(remote.text));
});

function multi(first: string, last: string) {
  const a = tab('intro', first);
  const b = tab('intro', last).documentTab.body.content[0]!;
  const startIndex = first.length + 2;
  a.documentTab.body.content.push({
    ...b,
    startIndex,
    endIndex: startIndex + last.length + 1,
  });
  return a;
}
const paragraphs = (...texts: string[]) => ({
  type: 'doc',
  attrs: schema.nodes.doc.create().attrs,
  content: texts.map((text) => content(text).content[0]!),
});

test('edits in other paragraphs are visible in a draft and never echoed back to Google', async (t) => {
  const { client, session, current, remote } = setup(t);
  const second = 'My paragraph';
  client.get.mock.mockImplementation(async (documentId) => ({
    documentId,
    revisionId: remote.revisionId,
    tabs: [multi(remote.text, second)],
  }));
  await session.open('one');
  session.edit(paragraphs('Hello', second + '!'));
  remote.text = 'The longer first line 🐦';
  remote.revisionId = 'r2';
  await session.poll();
  assert.deepEqual(current().draft, paragraphs(remote.text, second + '!'));
  assert.deepEqual(current().merged, current().draft);
  assert.deepEqual(current().tab.content, paragraphs(remote.text, second));
  assert.equal(current().conflict, undefined);
  session.edit(paragraphs(remote.text, second + '!!'));
  await session.save();
  const [id, rev, requests] = client.save.mock.calls[0]!.arguments;
  assert.equal(id, 'one');
  assert.equal(rev, 'r2');
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], {
    insertText: {
      location: {
        tabId: 'intro',
        index: remote.text.length + second.length + 2,
      },
      text: '!!',
    },
  });
});

test('a structural change still blocks a draft and repeated probes stop downloading the file', async (t) => {
  const { client, session, current, change } = setup(t);
  await session.open('one');
  const draft = {
    type: 'doc',
    content: [...content('Hello').content, ...content('Another line').content],
  };
  session.edit(draft);
  change('Changed');
  await session.refresh();
  assert.equal(current().conflict, true);
  assert.deepEqual(current().draft, draft);
  await session.refresh();
  assert.equal(client.get.mock.callCount(), 2);
  session.discard();
  await session.refresh(true);
  assert.equal(current().merged, undefined);
  assert.deepEqual(current().tab.content, content('Changed'));
});

test('active small docs use one direct read, then go back to lightweight probes when idle', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 500000 });
  const { session, client, remote, change, current } = setup(t);
  client.get.mock.mockImplementation(async (documentId) => ({
    documentId,
    revisionId: remote.revisionId,
    commentsViewMode: 'COMMENTS_VIEW_MODE_INCLUDED',
    tabs: [tab('intro', remote.text)],
  }));
  await session.open('one');
  const before = current();
  await session.poll();
  assert.equal(current(), before);
  assert.equal(client.get.mock.callCount(), 2);
  change('From Google');
  // Keep Drive on its existing version so only the Docs probe detects it.
  remote.version = before.metadata.version;
  t.mock.timers.tick(350);
  await session.poll();
  assert.equal(client.revision.mock.callCount(), 0);
  assert.equal(client.get.mock.callCount(), 3);
  assert.deepEqual(current().tab.content, content('From Google'));
  t.mock.timers.tick(3050);
  await session.poll();
  assert.equal(client.get.mock.callCount(), 3);
  assert.equal(client.revision.mock.callCount(), 1);
});

test('large Docs responses avoid repeated direct reads even with little body text', async (t) => {
  const { session, client, remote } = setup(t);
  client.get.mock.mockImplementation(async (documentId) => ({
    documentId,
    revisionId: remote.revisionId,
    commentsViewMode: 'COMMENTS_VIEW_MODE_INCLUDED',
    metadata: 'a'.repeat(260000),
    tabs: [tab('intro', remote.text)],
  }));
  await session.open('one');
  await session.poll();
  assert.equal(client.revision.mock.callCount(), 1);
  assert.equal(client.get.mock.callCount(), 1);
});

function runAutosave(t: TestContext, session: GoogleSession) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 500000 });
  t.after(session.autosave());
  return async (ms: number) => {
    t.mock.timers.tick(ms);
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
}

test('autosave coalesces keystrokes and cancels reverted or discarded drafts', async (t) => {
  const { session, client, current, change } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  session.edit(content('Hello!'));
  await advance(250);
  session.edit(content('Hello!!'));
  await advance(299);
  assert.equal(client.save.mock.callCount(), 0);
  client.save.mock.mockImplementationOnce(async () => {
    change('Hello!!');
    return 'r2';
  });
  await advance(1);
  assert.deepEqual(client.save.mock.calls[0]!.arguments[2][0], {
    insertText: { location: { tabId: 'intro', index: 6 }, text: '!!' },
  });
  assert.equal(current().draft, undefined);
  session.edit(content('Hello!!!'));
  session.edit(content('Hello!!'));
  await advance(1300);
  session.edit(content('Discard this'));
  session.discard();
  await advance(3000);
  assert.equal(client.save.mock.callCount(), 1);
});

test('continuous typing has a bounded wait and spaces out successive writes', async (t) => {
  const { session, client, change, remote } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    change('Hello!!!!');
    return 'r2';
  });
  for (let i = 1; i <= 4; i++) {
    session.edit(content('Hello' + '!'.repeat(i)));
    await advance(210);
  }
  assert.equal(client.save.mock.callCount(), 0);
  await advance(10);
  assert.equal(client.save.mock.callCount(), 1);
  session.edit(content('Hello!!!!!'));
  await advance(1099);
  assert.equal(client.save.mock.callCount(), 1);
  remote.text = 'Hello!!!!!';
  remote.revisionId = 'r3';
  await advance(1);
  assert.equal(client.save.mock.callCount(), 2);
  assert.equal(client.save.mock.calls[1]!.arguments[1], 'r2');
});

test('undo during a save is written against the new revision before switching documents', async (t) => {
  const { session, client, change, remote, current } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  const first = barrier();
  client.save.mock.mockImplementationOnce(async () => {
    await first.wait;
    change('Hello!');
    return 'r2';
  });
  client.save.mock.mockImplementationOnce(async () => {
    remote.text = 'Hello';
    remote.revisionId = 'r3';
    return 'r3';
  }, 1);
  session.edit(content('Hello!'));
  await advance(300);
  session.edit(content('Hello'));
  await advance(5000);
  const switching = session.flush();
  assert.equal(client.save.mock.callCount(), 1);
  assert.equal(session.close(), false);
  first.release();
  assert.ok(await switching);
  assert.equal(current().draft, undefined);
  assert.equal(current().doc.revisionId, 'r3');
  const [, revision, requests] = client.save.mock.calls[1]!.arguments;
  assert.equal(revision, 'r2');
  assert.deepEqual(requests[0], {
    deleteContentRange: {
      range: { tabId: 'intro', startIndex: 6, endIndex: 7 },
    },
  });
  assert.ok(session.close());
  await advance(3000);
  assert.equal(client.save.mock.callCount(), 2);
});

test('a lost response is reconciled before autosave retries so inserts never repeat', async (t) => {
  const { session, client, change, current } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  client.save.mock.mockImplementation(async () => {
    throw new GoogleError('unavailable');
  });
  session.edit(content('Hello!'));
  await advance(300);
  assert.equal(current().pendingWrite?.confirmed, false);
  session.edit(content('Hello!!'));
  await advance(3000);
  assert.equal(client.save.mock.callCount(), 1);
  await session.poll();
  await advance(1);
  assert.equal(client.save.mock.callCount(), 2);
  assert.equal(client.save.mock.calls[1]!.arguments[3], false);
  assert.deepEqual(client.save.mock.calls[1]!.arguments[2][0], {
    insertText: { location: { tabId: 'intro', index: 6 }, text: '!!' },
  });
  change('Hello!!');
  await advance(3000);
  await session.poll();
  await advance(5000);
  assert.equal(current().pendingWrite, undefined);
  assert.equal(current().draft, undefined);
  assert.equal(client.save.mock.callCount(), 2);
});

test('a matching write revision permits normalized font styles while more text is queued', async (t) => {
  const { session, client, current, change, remote } = setup(t);
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    change('Hello!');
    return 'r2';
  });
  const styled = tab('intro', 'Hello!');
  Object.assign(
    styled.documentTab.body.content[0]!.paragraph.elements[0]!.textRun,
    { textStyle: { fontSize: { magnitude: 11, unit: 'PT' } } }
  );
  client.get.mock.mockImplementationOnce(async (documentId) => ({
    documentId,
    revisionId: 'r2',
    tabs: [styled],
  }));
  session.edit(content('Hello!'));
  const saving = session.save();
  session.edit(content('Hello!!'));
  await saving;
  assert.deepEqual(current().draft, content('Hello!!'));
  assert.deepEqual(current().merged, current().draft);
  assert.ok(!current().conflict);
  remote.text = 'Hello!!';
  remote.revisionId = 'r3';
  await session.save();
  assert.deepEqual(client.save.mock.calls[1]!.arguments[2][0], {
    insertText: { location: { tabId: 'intro', index: 7 }, text: '!' },
  });
});

test('a remote edit after a commit never overwrites newer typing in the same paragraph', async (t) => {
  const { session, client, change, current, remote } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    change('Hello! Their edit');
    remote.revisionId = 'r3';
    return 'r2';
  });
  session.edit(content('Hello!'));
  const saving = session.save();
  session.edit(content('Hello! My edit'));
  await saving;
  assert.ok(!current().conflict);
  assert.deepEqual(current().draft, content('Hello! My edit Their edit'));
  assert.deepEqual(current().merged, current().draft);
  client.save.mock.mockImplementationOnce(async () => {
    remote.text = 'Hello! My edit Their edit';
    remote.revisionId = 'r4';
    return 'r4';
  });
  await advance(1100);
  assert.equal(client.save.mock.callCount(), 2);
  const [, revision, requests, collaborative] =
    client.save.mock.calls[1]!.arguments;
  assert.equal(revision, 'r3');
  assert.equal(collaborative, true);
  assert.deepEqual(requests, [
    {
      insertText: {
        location: { tabId: 'intro', index: 'Hello! '.length + 1 },
        text: 'My edit ',
      },
    },
  ]);
  assert.equal(await session.flush(), true);
});

test('an edit to another paragraph after a commit uses the new indices for queued typing', async (t) => {
  const { session, client, current, remote } = setup(t);
  let last = 'My paragraph';
  client.get.mock.mockImplementation(async (documentId) => ({
    documentId,
    revisionId: remote.revisionId,
    tabs: [multi(remote.text, last)],
  }));
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    last += '!';
    remote.text = 'Their longer paragraph';
    remote.revisionId = 'r3';
    return 'r2';
  });
  session.edit(paragraphs('Hello', 'My paragraph!'));
  const saving = session.save();
  session.edit(paragraphs('Hello', 'My paragraph!!'));
  await saving;
  assert.deepEqual(current().draft, paragraphs(remote.text, 'My paragraph!!'));
  assert.deepEqual(current().merged, current().draft);
  assert.ok(!current().conflict);
  const index = remote.text.length + 2 + last.length;
  last += '!';
  remote.revisionId = 'r4';
  assert.ok(await session.flush());
  const [, revision, requests] = client.save.mock.calls[1]!.arguments;
  assert.equal(revision, 'r3');
  assert.deepEqual(requests[0], {
    insertText: { location: { tabId: 'intro', index }, text: '!' },
  });
});

test('a rejected edit already undone in flight cannot strand the editor in an error state', async (t) => {
  const { session, client, current } = setup(t);
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    throw new GoogleError('invalid');
  });
  session.edit(content('Hello!'));
  const saving = session.save();
  session.edit(content('Hello'));
  await saving;
  assert.equal(current().draft, undefined);
  assert.equal(session.snapshot().error, undefined);
  assert.equal(await session.flush(), true);
  assert.equal(client.save.mock.callCount(), 1);
});

test('a denied write keeps the draft and suspends autosave until permissions are checked', async (t) => {
  const { session, client, current, remote } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    throw new GoogleError('denied');
  });
  session.edit(content('Hello!'));
  await advance(300);
  assert.equal(canEdit(current()), false);
  assert.deepEqual(current().draft, content('Hello!'));
  remote.canEdit = false;
  await advance(6500);
  await session.poll();
  await advance(2000);
  assert.equal(client.save.mock.callCount(), 1);
  assert.equal(await session.flush(), false);
});

test('same-paragraph autosave writes only the local delta using fresh UTF-16 coordinates', async (t) => {
  const { session, client, current, change, remote } = setup(t);
  const advance = runAutosave(t, session);
  remote.text = 'We write here.';
  await session.open('one');
  session.edit(content('We write here together.'));
  change('🐈 We write here.');
  await session.poll();
  assert.equal(current().doc.revisionId, 'r2');
  assert.deepEqual(current().draft, content('🐈 We write here together.'));
  assert.deepEqual(current().merged, current().draft);
  client.save.mock.mockImplementationOnce(async () => {
    remote.text = '🐈 We write here together.';
    remote.revisionId = 'r3';
    return 'r3';
  });
  await advance(300);
  const [, revision, requests, collaborative] =
    client.save.mock.calls[0]!.arguments;
  assert.equal(revision, 'r2');
  assert.equal(collaborative, true);
  assert.deepEqual(requests, [
    {
      insertText: {
        location: { tabId: 'intro', index: '🐈 We write here'.length + 1 },
        text: ' together',
      },
    },
  ]);
  assert.equal(current().draft, undefined);
});
test('a stale target is refreshed, rebased and retried without replaying an earlier insert', async (t) => {
  const { session, client, current, change, remote } = setup(t);
  const advance = runAutosave(t, session);
  await session.open('one');
  session.edit(content('Hello!'));
  client.save.mock.mockImplementationOnce(async () => {
    change('Well, Hello');
    throw new GoogleError('conflict');
  });
  await advance(300);
  assert.deepEqual(current().draft, content('Well, Hello!'));
  assert.ok(!current().conflict);
  client.save.mock.mockImplementationOnce(async () => {
    remote.text = 'Well, Hello!';
    remote.revisionId = 'r3';
    return 'r3';
  });
  await advance(1100);
  assert.equal(client.save.mock.callCount(), 2);
  assert.equal(client.save.mock.calls[1]!.arguments[1], 'r2');
  assert.equal(current().draft, undefined);
  assert.deepEqual(current().tab.content, content('Well, Hello!'));
});
test('convergent edits do not require a second write and structural changes stay revision pinned', async (t) => {
  const { session, client, current, change } = setup(t);
  await session.open('one');
  session.edit(content('Hello!'));
  change('Hello!');
  await session.refresh();
  assert.equal(current().draft, undefined);
  assert.ok(await session.flush());
  assert.equal(client.save.mock.callCount(), 0);
  session.edit(paragraphs('Hello!', 'A new line'));
  client.save.mock.mockImplementationOnce(async () => {
    throw new GoogleError('invalid');
  });
  await session.save();
  assert.equal(client.save.mock.calls[0]!.arguments[3], false);
});

test('typing on the left of a simultaneous insert stays beside the last acknowledged characters', async (t) => {
  const { session, client, remote, current } = setup(t);
  const advance = runAutosave(t, session);
  remote.text = 'Z';
  await session.open('one');
  client.save.mock.mockImplementationOnce(async () => {
    remote.text = 'Second author lZ';
    remote.revisionId = 'r2';
    return 'r2';
  });
  session.edit(content('Second author lZ'));
  await advance(300);
  session.edit(content('Second author likesZ'));
  remote.text = 'Second author lFirst author wrZ';
  remote.revisionId = 'r3';
  await session.refresh();
  assert.deepEqual(
    current().draft,
    content('Second author likesFirst author wrZ')
  );
});

test('two busy windows stay under one Google read quota while retaining fast bursts', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 500000 });
  const { session, client, remote } = setup(t);
  await session.open('one');
  let turns = 0;
  while (Date.now() < 560000) {
    // Regularly exercise the probe + full snapshot path.
    if (++turns % 3 === 0) remote.revisionId = 'r' + turns;
    const delay = await session.poll();
    if (turns < 3) assert.ok((delay ?? 0) <= 350);
    t.mock.timers.tick(Math.max(delay ?? 0, 350));
  }
  assert.ok(turns > 90);
  const reads = client.get.mock.callCount() + client.revision.mock.callCount();
  assert.ok(reads * 2 < 300);
});

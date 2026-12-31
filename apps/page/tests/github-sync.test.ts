import {
  attachTarget,
  resolveWorkspace,
  resumeTarget,
  lookupTarget,
} from '../src/library/githubTargets.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDocument, readMarkdownFile } from '../src/library/documents.ts';
import {
  GitHubAccountError,
  type githubRequest,
} from '../src/library/githubAccount.ts';
import { createGitHubIntegration } from '../src/library/githubIntegration.ts';
import type { GitHubRequests } from '../src/library/githubProtocol.ts';
import { editsFor, pushEdits } from '../src/library/githubSync.ts';
import {
  belongsTo,
  afterPush,
  generatedBranch,
  loadWorkspace,
  newPath,
  pullNumber,
  saveWorkspace,
  syncErrors,
  type GitHubWorkspace,
} from '../src/library/githubWorkspace.ts';

const login = 'a-writer';
const source = { name: 'example/writing', branch: 'main', private: true };
const workspace: GitHubWorkspace = {
  login,
  source,
  repo: source.name,
  branch: generatedBranch(login),
  base: source.branch,
  interval: 5,
};
const pull = {
  repo: 'fork/writing',
  branch: 'feature/notes',
  title: 'Notes',
  files: ['docs/notes.md'],
};
const signal = new AbortController().signal;
type Request = GitHubRequests[keyof GitHubRequests];
function mock(respond: (r: Request) => unknown) {
  const calls: Request[] = [];
  const request = (async (r: Request) => {
    calls.push(r);
    return respond(r);
  }) as typeof githubRequest;
  return { calls, request };
}

test('settings keep the same writing branch for a session, restore only for the same login and reject unsafe schedules', async (t) => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
    configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
  const { calls, request } = mock(() =>
    assert.fail('Creating settings should never publish a ref')
  );
  assert.match(workspace.branch, /^a-writer\/gt-page\/[0-9a-f]{12}$/);
  const w = await resolveWorkspace(
    login,
    source,
    { kind: 'new', branch: workspace.branch, interval: 5 },
    request
  );
  assert.deepEqual(w, workspace);
  saveWorkspace(w);
  assert.deepEqual(loadWorkspace(login), workspace);
  assert.equal(loadWorkspace('other'), undefined);
  const key = [...store.keys()][0]!;
  for (const bad of [
    { login: 'other' },
    { interval: 3 },
    { pull: null },
    { pull: { repo: source.name, number: 2, title: 'test' } },
    { branch: 'main' },
    { source: undefined },
  ]) {
    store.set(key, JSON.stringify({ ...w, ...bad }));
    assert.equal(loadWorkspace(login), undefined);
  }
  assert.deepEqual(calls, []);
});

test('new paths stay relative, support folders and never accept navigation or other file types', () => {
  assert.equal(newPath(' drafts/new piece '), 'drafts/new piece.md');
  assert.equal(newPath('examples/One.MDX'), 'examples/One.MDX');
  for (const value of [
    '',
    '/file.md',
    'a//b.md',
    '../a.md',
    'a/../b.md',
    'bad\\b.md',
    'a.txt',
    '.git/file.md',
  ])
    assert.throws(() => newPath(value));
});

test('PR numbers and URLs pin a manual workspace to the actual head, including forks', async () => {
  for (const value of [
    '57',
    '#57',
    'https://github.com/example/writing/pull/57/files#diff-a',
  ])
    assert.equal(pullNumber(source.name, value), 57);
  for (const value of [
    '0',
    '-2',
    'https://example.com/example/writing/pull/5',
    'https://github.com/other/writing/pull/5',
  ])
    assert.throws(() => pullNumber(source.name, value));
  const { calls, request } = mock(() => pull);
  const w = await resolveWorkspace(
    login,
    source,
    { kind: 'pull', value: '#57' },
    request
  );
  assert.deepEqual(calls, [{ action: 'pull', repo: source.name, number: 57 }]);
  assert.equal(w.repo, pull.repo);
  assert.equal(w.branch, pull.branch);
  assert.equal(w.interval, 0);
  const doc = attachTarget(makeDocument(), w, 'docs/notes.md');
  assert.equal(belongsTo(doc, { ...w, pull: undefined, interval: 5 }), false);
  assert.equal(belongsTo(doc, { ...w, login: 'other' }), false);
  const edits = [{ id: doc.id, path: 'docs/notes.md', text: 'New' }];
  await assert.rejects(
    pushEdits({ ...w, interval: 5 }, edits, 'Notes', true, signal, request),
    { message: syncErrors.target }
  );
  assert.equal(calls.length, 1);
  const moved = mock(() => ({ ...pull, branch: 'new-branch' }));
  await assert.rejects(
    pushEdits(w, edits, 'Notes', false, signal, moved.request),
    { message: syncErrors.target }
  );
  assert.equal(moved.calls.length, 1);
});

test('a push batches only the selected target, preserves typing during a write and never repeats a clean file', async () => {
  const first = attachTarget(
    await readMarkdownFile('first.md', '# Chapter\n'),
    workspace,
    'book/first.md'
  );
  const other = attachTarget(
    await readMarkdownFile('other.mdx', 'Notes'),
    workspace,
    'other.mdx'
  );
  const docs = [
    { ...first, githubDirty: true, githubSource: '# Old\n' },
    { ...other, githubDirty: true },
    {
      ...attachTarget(
        makeDocument(),
        { ...workspace, branch: 'main' },
        'wrong.md'
      ),
      githubDirty: true,
    },
    {
      ...attachTarget(
        makeDocument(),
        { ...workspace, login: 'other' },
        'hidden.md'
      ),
      githubDirty: true,
    },
    { ...makeDocument(), githubDirty: true },
  ];
  const edits = await editsFor(workspace, docs);
  assert.deepEqual(
    edits.map((e) => e.path),
    ['book/first.md', 'other.mdx']
  );
  const { calls, request } = mock((r) => {
    if (r.action === 'push') return { commit: 'committed' };
    assert.equal(r.action, 'read');
    assert.equal(r.branch, 'main');
    if (r.path === 'other.mdx') throw new GitHubAccountError('missing');
    return { sha: 'blob', text: '# Old\n' };
  });
  assert.equal(
    await pushEdits(workspace, edits, 'Writing', true, signal, request),
    'committed'
  );
  const sent = calls.at(-1)!;
  assert.equal(sent.action, 'push');
  assert.equal(sent.branch, workspace.branch);
  assert.equal(sent.base, 'main');
  assert.deepEqual(
    sent.files.map((f) => f.sha),
    ['blob', null]
  );
  const saved = afterPush(docs[0]!, edits[0]!);
  assert.equal(saved.githubDirty, false);
  assert.deepEqual(await editsFor(workspace, [saved]), []);
  const next = { ...first, content: makeDocument().content };
  const dirty = afterPush(next, edits[0]!);
  assert.ok(dirty.githubDirty);
  assert.equal(dirty.githubSource, edits[0]!.text);
});

test('a stale file blocks the entire batch, while a lost acknowledgment needs no second push', async () => {
  const w = { ...workspace, base: undefined };
  const edits = [
    { path: 'a.md', text: 'new', original: 'old', id: 'a' },
    { path: 'b.md', text: 'new', original: 'old', id: 'b' },
  ];
  const { request, calls } = mock((r) => {
    assert.equal(r.action, 'read');
    return { sha: 'blob', text: r.path === 'a.md' ? 'old' : 'incoming' };
  });
  await assert.rejects(
    pushEdits(w, edits, 'message', true, signal, request),
    /b\.md/
  );
  assert.equal(calls.length, 2);
  const same = mock(() => ({ text: 'new', sha: 'blob' }));
  assert.equal(
    await pushEdits(w, edits, 'message', true, signal, same.request),
    ''
  );
  assert.equal(same.calls.length, 2);
  await assert.rejects(
    pushEdits({ ...w, interval: 0 }, edits, 'message', true, signal, request),
    { message: syncErrors.target }
  );
});

test('a pasted URL cannot enroll a public draft into scheduled pushes or silently resume an enrolled file', async (t) => {
  const w = { ...workspace, base: undefined, branch: 'main' };
  const doc = attachTarget(makeDocument(), w, 'docs/file.md');
  t.mock.method(globalThis, 'fetch', async () => new Response('# Public'));
  const link = createGitHubIntegration().resolve(doc.githubUrl!)!;
  const result = await link.open({ drafts: [doc], signal });
  assert.equal(result.kind, 'draft');
  assert.equal(result.doc.githubTarget, undefined);
  assert.equal(result.doc.githubUrl, doc.githubUrl);
});

test('direct lookup resolves a PR outside the account list without fetching the repository tree', async () => {
  const { request, calls } = mock((r) => (r.action === 'repo' ? source : pull));
  const pr = await lookupTarget(
    login,
    'https://github.com/example/writing/pull/6/files',
    request
  );
  assert.ok('pull' in pr);
  assert.equal(pr.interval, 0);
  assert.equal(pr.pull?.number, 6);
  assert.equal(pr.repo, pull.repo);
  assert.deepEqual(calls, [
    { action: 'repo', repo: 'example/writing' },
    { action: 'pull', repo: 'example/writing', number: 6 },
  ]);
  await assert.rejects(
    lookupTarget(login, 'https://elsewhere.test/example/writing', request),
    { message: syncErrors.repo }
  );
  assert.equal(calls.length, 2);
});

test('switching back restores unpushed files even if the branch has never existed, and does not revive an old schedule', async () => {
  const draft = attachTarget(makeDocument(), workspace, 'chapter.md');
  const target = draft.githubTarget!;
  const missing = mock(() => {
    throw new GitHubAccountError('missing');
  });
  const w = await resumeTarget(login, target, missing.request);
  assert.equal(w.base, 'main');
  assert.equal(w.interval, 0);
  assert.ok(belongsTo(draft, w));
  const saved = mock(() => ({ sha: 'ready' }));
  const next = await resumeTarget(login, target, saved.request);
  assert.equal(next.base, undefined);
  assert.equal(next.interval, 0);
  assert.ok(belongsTo(draft, next));
  await assert.rejects(resumeTarget('another-user', target, saved.request), {
    message: syncErrors.account,
  });
  assert.equal(saved.calls.length, 1);
});

test('undoing all changes skips the push and clears pending status', async () => {
  const sourceText = '# Identical\n';
  const draft = attachTarget(
    await readMarkdownFile('book.md', sourceText),
    workspace,
    'book.md'
  );
  const doc = { ...draft, githubSource: sourceText, githubDirty: true };
  const clean: import('../src/library/githubSync.ts').GitHubEdit[] = [];
  assert.deepEqual(await editsFor(workspace, [doc], clean), []);
  assert.equal(clean.length, 1);
  const saved = afterPush(doc, clean[0]!);
  assert.equal(saved.githubDirty, false);
  assert.equal(saved.githubTarget?.base, 'main');
});

test('a reviewed PR push rechecks the fork and writes only its head branch', async () => {
  const { calls, request } = mock((r) => {
    if (r.action === 'pull') return pull;
    if (r.action === 'read') return { sha: 'a'.repeat(40), text: 'Start' };
    if (r.action === 'push') return { commit: 'published' };
    assert.fail('unrelated GitHub request');
  });
  const w = await resolveWorkspace(
    login,
    source,
    { kind: 'pull', value: '4' },
    request
  );
  const changes = [
    { id: '1', path: 'docs/notes.md', original: 'Start', text: 'Revised' },
  ];
  assert.equal(
    await pushEdits(w, changes, 'Update notes', false, signal, request),
    'published'
  );
  assert.deepEqual(
    calls.map((c) => c.action),
    ['pull', 'pull', 'read', 'push']
  );
  const last = calls.at(-1)!;
  assert.equal(last.action, 'push');
  assert.equal(last.repo, pull.repo);
  assert.equal(last.branch, pull.branch);
  assert.equal(last.base, undefined);
});

test('disconnecting before the last read finishes prevents a scheduled push', async () => {
  const cancel = new AbortController();
  const { calls, request } = mock((r) => {
    assert.equal(r.action, 'read');
    cancel.abort();
    return { sha: 'a'.repeat(40), text: 'Original' };
  });
  const changes = [
    { id: '1', path: 'docs/notes.md', original: 'Original', text: 'Revised' },
  ];
  await assert.rejects(
    pushEdits(workspace, changes, 'Edit', true, cancel.signal, request),
    { name: 'AbortError' }
  );
  assert.equal(calls.length, 1);
});

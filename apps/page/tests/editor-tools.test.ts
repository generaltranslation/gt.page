import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditorTools, type ToolState } from '../src/remix/editorTools.ts';
import {
  compilerErrors,
  revisionErrors,
  toolErrors,
} from '../src/remix/errors.ts';
import type { Sources } from '../src/remix/edits.ts';
import {
  canUndo,
  changeBuild,
  readBuild,
  type Revision,
} from '../src/remix/revisions.ts';

const file = 'Page.tsx';
function revision(id: string): Revision {
  return { id, sources: { [file]: id }, js: 'bundle ' + id, css: '' };
}

function edit(find: string, content: string) {
  return { reply: 'Update page', edits: [{ file, find, content }] };
}

function editor(saved?: Revision) {
  const writes: (Revision | 'undo')[] = [];
  const state: ToolState = {
    saved,
    ready: false,
    failed: false,
    blocked: false,
    undoAvailable: false,
    show: (build) => {
      state.preview = build;
    },
    save: (build) => writes.push(build),
  };
  const host = {
    current: () => state,
    original: async () => revision('original').sources,
    compile: async (sources: Sources) => ({
      js: 'bundle ' + sources[file],
      css: '',
    }),
  };
  return { call: createEditorTools(host), state, host, writes };
}

test('reads the active files, stacks edits on the preview and discards without writing', async () => {
  const { call, state, writes } = editor();
  const read = () => call('read_editor_source', { file });
  assert.partialDeepStrictEqual(await read(), { text: 'original' });
  state.saved = revision('saved');
  assert.partialDeepStrictEqual(await read(), { text: 'saved' });
  const first = await call('preview_editor_changes', edit('saved', 'one'));
  assert.ok(state.preview?.id);
  assert.deepEqual(first, {
    preview: state.preview.id,
    files: [file],
    saved: false,
  });
  const initial = state.preview;
  await call('preview_editor_changes', edit('one', 'two'));
  assert.notEqual(state.preview.id, initial.id);
  assert.partialDeepStrictEqual(await call('get_editor_state', {}), {
    files: [file],
    saved: 'saved',
    preview: state.preview.id,
    ready: false,
  });
  assert.partialDeepStrictEqual(await read(), { text: 'two' });
  assert.equal(initial.sources[file], 'one');
  assert.deepEqual(await call('discard_editor_preview', {}), {
    discarded: true,
  });
  assert.partialDeepStrictEqual(await read(), { text: 'saved' });
  assert.deepEqual(writes, []);
});

test('source pages resume within long lines, then at the next line boundary', async () => {
  const longLine = 'a😀bc'.repeat(5000);
  const lines = [
    'head',
    longLine,
    ...Array.from({ length: 101 }, (_, i) => 'line ' + i),
  ];
  const { call } = editor({
    ...revision('saved'),
    sources: { [file]: lines.join('\n') },
  });
  const read = (line: number, offset = 0) =>
    call('read_editor_source', { file, line, offset });
  assert.deepEqual(await read(1), {
    file,
    line: 1,
    text: 'head\n' + longLine.slice(0, 11995),
    nextLine: 2,
    offset: 11995,
  });
  assert.deepEqual(await read(2, 11995), {
    file,
    line: 2,
    text: longLine.slice(11995, 23995),
    nextLine: 2,
    offset: 23995,
  });
  assert.deepEqual(await read(2, 23995), {
    file,
    line: 2,
    text: [longLine.slice(23995), ...lines.slice(2, 101)].join('\n'),
    nextLine: 102,
  });
  assert.deepEqual(await read(102), {
    file,
    line: 102,
    text: 'line 99\nline 100',
    nextLine: undefined,
  });
  for (const args of [
    { line: 0 },
    { line: 104 },
    { offset: 5 },
    { file: '../Page.tsx' },
    { file: 'missing.ts' },
  ]) {
    assert.ok('error' in (await call('read_editor_source', { file, ...args })));
  }
});

test('only the exact ready preview saves and only a matching saved revision can undo', async () => {
  const { call, state, writes } = editor(revision('active'));
  const preview = revision('pending');
  state.preview = preview;
  const save = (id: string) => call('save_editor_preview', { id });
  const undo = (id: string) => call('undo_editor_change', { id });
  assert.ok('error' in (await save(preview.id)));
  state.ready = true;
  state.failed = true;
  assert.ok('error' in (await save(preview.id)));
  state.failed = false;
  assert.ok('error' in (await save('stale')));
  state.undoAvailable = true;
  assert.ok('error' in (await undo('active')));
  assert.deepEqual(writes, []);
  assert.deepEqual(await save(preview.id), { saved: preview.id });
  state.saved = preview;
  state.preview = undefined;
  assert.ok('error' in (await undo('active')));
  state.undoAvailable = false;
  assert.ok('error' in (await undo(preview.id)));
  state.undoAvailable = true;
  assert.deepEqual(await undo(preview.id), { undone: preview.id });
  assert.deepEqual(writes, [preview, 'undo']);
});

test('late compiles cannot replace a newer preview or survive cancellation', async () => {
  const { call, state, host } = editor();
  let finish!: () => void;
  const compiling = new Promise<void>((resolve) => {
    finish = resolve;
  });
  host.compile = async () => {
    await compiling;
    return { js: 'new bundle', css: '' };
  };
  const change = edit('original', 'pending');
  assert.deepEqual(
    await call('preview_editor_changes', change, AbortSignal.abort()),
    { error: toolErrors.stopped }
  );
  const pending = call('preview_editor_changes', change);
  assert.ok('error' in (await call('preview_editor_changes', change)));
  assert.partialDeepStrictEqual(await call('get_editor_state', {}), {
    busy: true,
  });
  const newer = revision('newer');
  state.preview = newer;
  finish();
  assert.deepEqual(await pending, { error: toolErrors.canceled });
  assert.equal(state.preview, newer);
  const abort = new AbortController();
  const canceled = call(
    'preview_editor_changes',
    edit('newer', 'pending'),
    abort.signal
  );
  abort.abort();
  assert.ok('error' in (await canceled));
  assert.equal(state.preview, newer);
  assert.partialDeepStrictEqual(await call('get_editor_state', {}), {
    busy: false,
  });
});

test('bad edits and compiler errors preserve the preview', async () => {
  const { call, state, host } = editor();
  const preview = revision('current');
  state.preview = preview;
  for (const find of ['missing', 'current']) {
    assert.ok(
      'error' in (await call('preview_editor_changes', edit(find, 'current')))
    );
  }
  host.compile = async () => {
    throw new SyntaxError('Unexpected token in Page.tsx');
  };
  assert.deepEqual(
    await call('preview_editor_changes', edit('current', 'broken')),
    {
      error:
        'The editor code has a syntax error (“Unexpected token in Page.tsx”). Correct the code and preview the changes again.',
    }
  );
  assert.equal(state.preview, preview);
});

test('host exceptions are never returned as compiler diagnostics', async () => {
  const { call, state, host } = editor();
  const fail = (): never => {
    throw Error('private host details');
  };
  const change = edit('original', 'new');
  host.compile = fail;
  assert.deepEqual(await call('preview_editor_changes', change), {
    error: compilerErrors.compile,
  });
  host.compile = async () => ({ js: '', css: '' });
  state.show = fail;
  const displayError = await call('preview_editor_changes', change);
  host.original = fail;
  const loadError = await call('preview_editor_changes', change);
  state.preview = revision('ready');
  state.ready = true;
  state.save = fail;
  const saveError = await call('save_editor_preview', { id: state.preview.id });
  for (const result of [loadError, displayError, saveError]) {
    assert.ok('error' in result);
    assert.doesNotMatch(JSON.stringify(result), /private host details/);
  }
});

function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

test('a malformed revision never exposes stored source in a parse error', () => {
  assert.throws(
    () => readBuild({ ...storage(), getItem: () => 'private source' }),
    {
      message: revisionErrors.invalid,
    }
  );
});

test('saved editor builds keep running while previews drop the former embedded grader', async () => {
  const local = storage();
  const tab = storage();
  const saved = {
    ...revision('one'),
    js: "function loadPackage() { return load('gt-grader.ts') }",
    sources: { [file]: 'one', 'gt-grader.ts': 'old dependency' },
  };
  changeBuild(local, tab, undefined, { save: saved });
  const loaded = readBuild(local);
  assert.ok(loaded);
  assert.equal(loaded.js, saved.js);
  const { call, state } = editor(loaded);
  assert.partialDeepStrictEqual(await call('get_editor_state', {}), {
    files: [file],
  });
  await call('preview_editor_changes', edit('one', 'two'));
  assert.ok(state.preview);
  assert.deepEqual(state.preview.sources, { [file]: 'two' });
  assert.equal(local.getItem('gt-page-build'), JSON.stringify(saved));
  changeBuild(local, tab, loaded, { save: state.preview });
  changeBuild(local, tab, state.preview, 'undo');
  assert.equal(local.getItem('gt-page-build'), JSON.stringify(saved));
});

test('a different tab cannot use an old undo checkpoint or overwrite a newer save', () => {
  const local = storage();
  const tab = storage();
  const other = storage();
  const a = revision('one');
  const b = revision('two');
  changeBuild(local, tab, undefined, { save: a });
  changeBuild(local, other, a, { save: b });
  const current = readBuild(local);
  assert.equal(canUndo(tab, current), false);
  assert.throws(() => changeBuild(local, tab, current, 'undo'));
  assert.throws(() => changeBuild(local, tab, a, { save: revision('three') }));
  assert.deepEqual(readBuild(local), b);
  assert.deepEqual(changeBuild(local, other, current, 'undo'), a);
  assert.deepEqual(readBuild(local), a);
  assert.equal(canUndo(other, a), false);
});

test('a failed save preserves both the last build and the ability to undo it', () => {
  const local = storage();
  const session = storage();
  const a = revision('first');
  const save = revision('second');
  changeBuild(local, session, undefined, { save: a });
  const full = {
    ...local,
    setItem() {
      throw Error('quota');
    },
  };
  assert.throws(() => changeBuild(full, session, a, { save }), /quota/);
  assert.deepEqual(readBuild(local), a);
  assert.ok(canUndo(session, a));
  changeBuild(local, session, a, 'undo');
  assert.equal(readBuild(local), undefined);
  assert.equal(canUndo(session, a), false);
});

test('a document dialog pauses edits while desktop status checks keep working', async () => {
  const { call, state, writes } = editor();
  state.paused = true;
  assert.partialDeepStrictEqual(await call('get_editor_state', {}), {
    busy: true,
  });
  assert.ok(
    'error' in (await call('preview_editor_changes', edit('original', 'new')))
  );
  assert.equal(state.preview, undefined);
  assert.deepEqual(writes, []);
  state.paused = false;
  assert.ok(
    'preview' in (await call('preview_editor_changes', edit('original', 'new')))
  );
  state.blocked = true;
  assert.ok('error' in (await call('get_editor_state', {})));
});

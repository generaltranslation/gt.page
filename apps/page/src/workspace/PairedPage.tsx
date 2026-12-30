import { connectionErrors } from './errors';
import { useEffect, useState } from 'react';
import { formatMessage } from '../editor/locale';
import { Picker } from '../editor/Surfaces';
import { object, validPath } from '../remix/edits';
import type { ToolCall } from '../remix/toolDefinitions.ts';
import { paired as t, workspace, rulePreview } from './messages.en-US';
import './paired.css';

type State = {
  files: string[];
  saved: string | null;
  preview: string | null;
  rulePreview?: string;
  ready: boolean;
  failed: boolean;
  busy: boolean;
  undoAvailable: boolean;
};

function validState(value: unknown): value is State {
  return (
    object(value) &&
    Array.isArray(value.files) &&
    value.files.length > 0 &&
    value.files.every(validPath) &&
    (value.rulePreview === undefined ||
      typeof value.rulePreview === 'string') &&
    [value.saved, value.preview].every(
      (id) => id === null || typeof id === 'string'
    ) &&
    [value.ready, value.failed, value.busy, value.undoAvailable].every(
      (flag) => typeof flag === 'boolean'
    )
  );
}

type Cursor = { line: number; offset: number };
type Source = { text: string; next?: Cursor };

function sourcePage(value: unknown, file: string, line: number): Source {
  if (
    !object(value) ||
    value.file !== file ||
    value.line !== line ||
    typeof value.text !== 'string'
  )
    throw Error(connectionErrors.lost);
  const { text, nextLine, offset = 0 } = value;
  if (nextLine === undefined) return { text };
  if (
    typeof nextLine !== 'number' ||
    !Number.isSafeInteger(nextLine) ||
    nextLine < line ||
    typeof offset !== 'number' ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw Error(connectionErrors.lost);
  return { text, next: { line: nextLine, offset } };
}

export function PairedPage({ call }: { call: ToolCall }) {
  const [state, setState] = useState<State>();
  const [lost, setLost] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [selected, select] = useState('page.css');

  // The connected tab can also save or dismiss the preview directly.
  useEffect(() => {
    if (pending || lost) return;
    let active = true;
    let timer: number;
    async function refresh() {
      try {
        const current = await call('get_editor_state', {});
        if (!active) return;
        if (!validState(current)) return setLost(true);
        setState(current);
        const waiting = current.preview && !current.ready && !current.failed;
        timer = window.setTimeout(() => void refresh(), waiting ? 500 : 4000);
      } catch {
        if (active) setLost(true);
      }
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [call, pending, lost]);

  async function update(name: string, args: object, form?: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const result = await call(name, args);
      if (!object(result)) return setLost(true);
      if (typeof result.error === 'string') setError(result.error);
      else form?.reset();
    } catch {
      setLost(true);
    } finally {
      setPending(false);
    }
  }

  if (lost || !state)
    return (
      <output className='startup-error'>
        {lost ? connectionErrors.lost : t.loading}
      </output>
    );
  const file = state.files.includes(selected) ? selected : state.files[0]!;
  const busy = pending || state.busy;
  const { preview, saved, rulePreview: previewId } = state;
  const status =
    previewId && !pending
      ? t.ruleReady
      : busy
        ? t.working
        : preview
          ? state.failed
            ? connectionErrors.previewFailed
            : state.ready
              ? t.previewReady
              : t.rendering
          : saved
            ? t.saved
            : t.active;
  return (
    <main className='paired'>
      <header>
        <h1>{t.heading}</h1>
        <span>{t.connected}</span>
      </header>
      <p>{t.help}</p>
      <div className='paired-controls'>
        <Picker
          aria-label={t.file}
          options={state.files.map((value) => ({ value, label: value }))}
          value={file}
          disabled={busy}
          onChange={(event) => {
            select(event.currentTarget.value);
            setError('');
          }}
        />
        <output>{status}</output>
        {previewId ? (
          <>
            <button
              type='button'
              disabled={pending}
              onClick={() => void update('discard_rule_preview', { previewId })}
            >
              {rulePreview.discard}
            </button>
            <button
              type='button'
              className='dark-button'
              disabled={pending}
              onClick={() => void update('save_rule', { previewId })}
            >
              {rulePreview.keep}
            </button>
          </>
        ) : preview ? (
          <>
            <button
              type='button'
              disabled={busy}
              onClick={() => void update('discard_editor_preview', {})}
            >
              {workspace.discardPreview}
            </button>
            <button
              type='button'
              className='dark-button'
              disabled={busy || !state.ready || state.failed}
              onClick={() =>
                void update('save_editor_preview', { id: preview })
              }
            >
              {workspace.keepPreview}
            </button>
          </>
        ) : (
          saved &&
          state.undoAvailable && (
            <button
              type='button'
              disabled={busy}
              onClick={() => void update('undo_editor_change', { id: saved })}
            >
              {workspace.undoEditor}
            </button>
          )
        )}
      </div>
      <form
        key={file}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          void update(
            'preview_editor_changes',
            {
              reply: formatMessage(t.change, { file }),
              edits: [
                {
                  file,
                  find: fields.get('find'),
                  content: fields.get('replace'),
                },
              ],
            },
            form
          );
        }}
      >
        <label>
          {t.find}
          <textarea
            name='find'
            required
            rows={3}
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <label>
          {t.replace}
          <textarea
            name='replace'
            rows={3}
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <button className='dark-button' type='submit' disabled={busy}>
          {t.preview}
        </button>
      </form>
      {error && (
        <p className='danger' role='alert'>
          {error}
        </p>
      )}
      <SourceViewer
        key={JSON.stringify([file, preview, saved])}
        call={call}
        file={file}
        onLoss={setLost}
      />
    </main>
  );
}

function SourceViewer({
  call,
  file,
  onLoss,
}: {
  call: ToolCall;
  file: string;
  onLoss: (lost: boolean) => void;
}) {
  const [history, setHistory] = useState<Cursor[]>([{ line: 1, offset: 0 }]);
  const [page, setPage] = useState<Source>();
  const cursor = history.at(-1)!;
  useEffect(() => {
    let active = true;
    void call('read_editor_source', { file, ...cursor })
      .then((value) => {
        if (active) setPage(sourcePage(value, file, cursor.line));
      })
      .catch(() => {
        if (active) onLoss(true);
      });
    return () => {
      active = false;
    };
  }, [call, file, cursor, onLoss]);
  function go(next: Cursor[]) {
    setPage(undefined);
    setHistory(next);
  }
  const next = page?.next;
  return (
    <>
      <div className='paired-controls'>
        <strong>{formatMessage(t.line, cursor)}</strong>
        <button
          type='button'
          disabled={history.length < 2}
          onClick={() => go(history.slice(0, -1))}
        >
          {t.previous}
        </button>
        <button
          type='button'
          disabled={!next}
          onClick={() => next && go([...history, next])}
        >
          {t.next}
        </button>
      </div>
      {page && <pre aria-label={t.source}>{page.text}</pre>}
    </>
  );
}

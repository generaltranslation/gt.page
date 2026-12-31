import { useEffect, useState } from 'react';
import { Modal, navigateList } from '../editor/Surfaces';
import {
  historyLimit,
  localDocuments as store,
  type PageDocument,
} from '../library/storage';
import { versionPreview } from '../library/versions';
import { documentName, suggestedName } from '../library/documentName';
import { formatMessage, locale, userMessage } from '../editor/locale';
import { libraryErrors } from '../library/errors';
import { editor } from '../editor/messages.en-US';
import { workspace, dialog, dialogTitles } from './messages.en-US';

export type Mode = keyof typeof dialogTitles;
export const modes = Object.keys(dialogTitles) as Mode[];
const snapshotDate = new Intl.DateTimeFormat(locale, {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

type Props = {
  mode: Mode;
  doc: PageDocument;
  close: () => void;
  remove: () => Promise<void>;
  apply: (patch: { title: string; content?: PageDocument['content'] }) => void;
};
export function Dialog({ mode, doc, close, remove, apply }: Props) {
  const suggestion = mode === 'rename' ? suggestedName(doc.content) : '';
  const [text, setText] = useState(doc.title.trim() || suggestion);
  const [snapshots, setSnapshots] = useState<PageDocument[]>();
  const [unchanged, setUnchanged] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  function fail(e: unknown) {
    setError(userMessage(e, libraryErrors.access));
  }
  useEffect(() => {
    if (mode === 'history')
      store.history(doc.id).then(setSnapshots).catch(fail);
  }, [doc.id, mode]);
  async function snapshot() {
    setError('');
    setUnchanged(false);
    setUnchanged(!(await store.checkpoint(doc)));
    setSnapshots(await store.history(doc.id));
  }
  function submit() {
    switch (mode) {
      case 'rename':
        apply({ title: text.trim() });
        break;
      case 'delete':
        if (deleting) return;
        setDeleting(true);
        remove().catch((e) => {
          setDeleting(false);
          fail(e);
        });
        break;
      case 'history':
        snapshot().catch(fail);
        break;
    }
  }
  if (mode === 'rename')
    return (
      <Modal
        title={dialogTitles.rename}
        command={workspace.rename}
        onClose={close}
        onSubmit={submit}
      >
        <input
          value={text}
          aria-label={dialog.name}
          autoComplete='off'
          placeholder={suggestion || editor.untitled}
          onChange={(e) => setText(e.target.value)}
        />
      </Modal>
    );
  if (mode === 'delete')
    return (
      <Modal
        title={formatMessage(dialog.deleteTitle, { title: documentName(doc) })}
        command={editor.delete}
        error={error}
        destructive
        busy={deleting}
        onClose={close}
        onSubmit={submit}
      >
        <p>{dialog.deleteDetail}</p>
      </Modal>
    );
  return (
    <Modal
      title={dialogTitles.history}
      command={dialog.snapshot}
      dismiss={editor.close}
      size='medium'
      error={error}
      status={unchanged ? dialog.unchanged : ''}
      loading={!snapshots && !error}
      onClose={close}
      onSubmit={submit}
    >
      <p>{formatMessage(dialog.explainHistory, { limit: historyLimit })}</p>
      {snapshots?.length === 0 && (
        // As tall as a row, so the first snapshot takes its place.
        <div className='versions'>
          <p className='version'>{dialog.noSnapshots}</p>
        </div>
      )}
      {!!snapshots?.length && (
        <div className='versions' onKeyDownCapture={navigateList}>
          {snapshots.map((item) => (
            <div className='version' key={item.updatedAt}>
              <div>
                <strong>{snapshotDate.format(item.updatedAt)}</strong>
                <span className='ellipsis'>{versionPreview(item, doc)}</span>
              </div>
              <button
                type='button'
                onClick={() =>
                  store
                    .checkpoint(doc)
                    .then(() =>
                      apply({ title: item.title, content: item.content })
                    )
                    .catch(fail)
                }
              >
                {dialog.restore}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

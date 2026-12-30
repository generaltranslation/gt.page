import { useEffect, useState } from 'react';
import { X, Plus } from 'lucide-react';
import { Modal, navigateList } from '../editor/Surfaces';
import {
  historyLimit,
  localDocuments as store,
  type PageDocument,
} from '../library/storage';
import { plaintext } from '../library/documents';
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
  const [snapshots, setSnapshots] = useState<PageDocument[]>([]);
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
    await store.checkpoint(doc);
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
  return (
    <Modal label={dialogTitles[mode]} onClose={close} onSubmit={submit}>
      <div className='dialog-content'>
        <div className='row-between'>
          <h2>{dialogTitles[mode]}</h2>
          <button type='button' onClick={close} aria-label={dialog.close}>
            <X size={16} />
          </button>
        </div>
        {mode === 'rename' && (
          <>
            <input
              value={text}
              aria-label={dialog.name}
              placeholder={suggestion || editor.untitled}
              onChange={(e) => setText(e.target.value)}
            />
            <button type='submit' className='dark-button'>
              {workspace.rename}
            </button>
          </>
        )}
        {mode === 'delete' && (
          <>
            <p>
              {formatMessage(dialog.confirmDelete, {
                title: documentName(doc),
              })}
            </p>
            <div className='dialog-actions'>
              <button type='button' onClick={close}>
                {editor.cancel}
              </button>
              <button type='submit' className='destroy' disabled={deleting}>
                {editor.delete}
              </button>
            </div>
          </>
        )}
        {mode === 'history' && (
          <div onKeyDownCapture={navigateList}>
            <p>
              {formatMessage(dialog.explainHistory, { limit: historyLimit })}
            </p>
            <button type='submit' className='dark-button'>
              <Plus size={16} />
              {dialog.snapshot}
            </button>
            {snapshots.map((item) => (
              <div className='version' key={item.updatedAt}>
                <div>
                  <strong>{documentName(item)}</strong>
                  <small>{snapshotDate.format(item.updatedAt)}</small>
                  <span className='ellipsis'>
                    {plaintext(item).slice(0, 65)}
                  </span>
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
        {error && (
          <p className='danger' role='alert'>
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

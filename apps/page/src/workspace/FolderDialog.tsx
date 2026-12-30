import { folderErrors } from './errors';
import { useState } from 'react';
import { X } from 'lucide-react';
import { formatMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { Modal, Picker } from '../editor/Surfaces';
import {
  folderName,
  parentFolder,
  renameFolder,
  folderNameIssue,
  type Folder,
} from '../library/folders';
import { dialog, folders as t, workspace } from './messages.en-US';

export type FolderAction =
  | { mode: 'new' | 'rename'; path: string }
  | { mode: 'move'; path: string; file?: { id: string; title: string } };

type Props = {
  action: FolderAction;
  folders: readonly Folder[];
  close: () => void;
  save: (folders: Folder[], path: string) => void;
  move: (id: string, path: string) => void;
};

export function FolderDialog({ action, folders, close, save, move }: Props) {
  const { mode, path } = action;
  const file = action.mode === 'move' ? action.file : undefined;
  const name = folderName(path);
  const [text, setText] = useState(mode === 'new' ? '' : name);
  const [parent, setParent] = useState(
    mode === 'new' || file ? path : parentFolder(path)
  );
  const [error, setError] = useState('');
  const label =
    mode === 'move'
      ? formatMessage(t.moveTitle, { title: file?.title ?? name })
      : t[mode];

  function submit() {
    if (file) {
      move(file.id, parent);
      return;
    }
    const segment = text.trim();
    const issue = folderNameIssue(segment);
    if (issue) return setError(folderErrors[issue]);
    const next = parent ? parent + '/' + segment : segment;
    if (mode !== 'new' && next === path) return close();
    if (folders.some((folder) => folder.path === next))
      return setError(
        mode === 'move' ? folderErrors.destinationTaken : folderErrors.taken
      );
    save(
      mode === 'new'
        ? [...folders, { path: next, files: [] }]
        : renameFolder(folders, path, next),
      next
    );
  }

  return (
    <Modal label={label} onClose={close} onSubmit={submit}>
      <div className='dialog-content folder-dialog'>
        <div className='row-between'>
          <h2>{label}</h2>
          <button type='button' onClick={close} aria-label={dialog.close}>
            <X size={16} />
          </button>
        </div>
        {mode === 'move' ? (
          <Picker
            aria-label={t.destination}
            value={parent}
            onChange={(e) => {
              setParent(e.target.value);
              setError('');
            }}
            options={[
              { value: '', label: workspace.documents },
              ...folders
                .filter(
                  ({ path: dest }) =>
                    file || (dest !== path && !dest.startsWith(path + '/'))
                )
                .map(({ path: dest }) => ({
                  value: dest,
                  label:
                    workspace.documents + ' / ' + dest.split('/').join(' / '),
                })),
            ]}
          />
        ) : (
          <input
            aria-label={t.name}
            placeholder={t.name}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError('');
            }}
          />
        )}
        {error && (
          <p role='alert' className='danger'>
            {error}
          </p>
        )}
        <div className='dialog-actions'>
          <button type='button' onClick={close}>
            {editor.cancel}
          </button>
          <button type='submit' className='dark-button'>
            {mode === 'new'
              ? t.create
              : mode === 'move'
                ? t.move
                : workspace.rename}
          </button>
        </div>
      </div>
    </Modal>
  );
}

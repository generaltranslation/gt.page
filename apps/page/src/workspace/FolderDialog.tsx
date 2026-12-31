import { folderErrors } from './errors';
import { useState } from 'react';
import { FolderIcon } from '@heroicons/react/16/solid';
import { formatMessage } from '../editor/locale';
import { ChoiceList, Modal } from '../editor/Surfaces';
import {
  folderName,
  parentFolder,
  renameFolder,
  folderNameIssue,
  type Folder,
} from '../library/folders';
import { folders as t, workspace } from './messages.en-US';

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

// Lists each folder under its parent, leaving out a folder that is moving.
function destinations(
  folders: readonly Folder[],
  moving?: string,
  parent = '',
  level = 1
): { value: string; label: string; level: number; context: string }[] {
  return folders
    .filter(({ path }) => path !== moving && parentFolder(path) === parent)
    .flatMap(({ path }) => [
      {
        value: path,
        label: folderName(path),
        level,
        context: parent.split('/').join(' / '),
      },
      ...destinations(folders, moving, path, level + 1),
    ]);
}

export function FolderDialog({ action, folders, close, save, move }: Props) {
  const { mode, path } = action;
  const file = action.mode === 'move' ? action.file : undefined;
  const name = folderName(path);
  const [text, setText] = useState(mode === 'new' ? '' : name);
  const current = mode === 'new' || file ? path : parentFolder(path);
  const [parent, setParent] = useState(current);
  const [error, setError] = useState('');
  const label =
    mode === 'move'
      ? formatMessage(t.moveTitle, { title: file?.title ?? name })
      : mode === 'new' && path
        ? formatMessage(t.newIn, { title: name })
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
    <Modal
      title={label}
      command={
        mode === 'new' ? t.create : mode === 'move' ? t.move : workspace.rename
      }
      error={error}
      invalid={mode !== 'move'}
      disabled={mode === 'move' && parent === current}
      onClose={close}
      onSubmit={submit}
    >
      {mode === 'move' ? (
        <ChoiceList
          label={t.destination}
          value={parent}
          onChange={(value) => {
            setParent(value);
            setError('');
          }}
          options={[
            { value: '', label: workspace.documents, level: 0 },
            ...destinations(folders, file ? undefined : path),
          ].map((option) => ({
            ...option,
            icon: <FolderIcon className='inline-icon' />,
            note: option.value === current ? t.current : undefined,
          }))}
        />
      ) : (
        <input
          aria-label={t.name}
          autoComplete='off'
          placeholder={t.name}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
        />
      )}
    </Modal>
  );
}

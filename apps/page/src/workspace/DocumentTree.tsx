import { createPortal } from 'react-dom';
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { FolderIcon, FolderOpenIcon } from '@heroicons/react/16/solid';
import {
  ChevronDown,
  Ellipsis,
  FilePlus2,
  FolderInput,
  FolderPlus,
  PenLine,
  Trash2,
} from 'lucide-react';
import { formatMessage, locale } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { Dropdown } from '../editor/Surfaces';
import { documentName } from '../library/documentName';
import {
  documentFormat,
  isBlankDraft,
  makeDocument,
} from '../library/documents';
import {
  folderName,
  moveToFolder,
  parentFolder,
  type Folder,
} from '../library/folders';
import { insertionIndex } from '../library/order';
import type { PageDocument } from '../library/storage';
import { DocumentList } from './DocumentList';
import { FolderDialog, type FolderAction } from './FolderDialog';
import { GoogleTabs, type GoogleTabControls } from './GoogleDocs';
import { folders as t, workspace } from './messages.en-US';

type Props = {
  docs: readonly PageDocument[];
  active: string;
  google?: GoogleTabControls;
  open: (id: string) => void;
  add: (doc: PageDocument, path: string) => void;
  request: (mode: 'delete' | 'rename', id: string) => void;
  reorder: (id: string, to: number) => void;
  folders: readonly Folder[];
  saveFolders: (folders: Folder[]) => void;
};

function groupByFolder<T>(items: readonly T[], getPath: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const path = getPath(item);
    const siblings = groups.get(path);
    if (siblings) siblings.push(item);
    else groups.set(path, [item]);
  }
  return groups;
}

// The opening workspace renders the same root controls while storage loads.
export function FolderRow({
  path = '',
  expanded = true,
  onToggle,
  onNew,
  children,
}: {
  path?: string;
  expanded?: boolean;
  onToggle?: () => void;
  onNew?: () => void;
  children?: ReactNode;
}) {
  const Icon = expanded ? FolderOpenIcon : FolderIcon;
  const toggle = (
    <button
      type='button'
      className='folder-toggle'
      data-entry=''
      data-folder={path}
      aria-expanded={expanded}
      title={path || undefined}
      onClick={onToggle}
    >
      {path && <Icon className='inline-icon' />}
      <span className='ellipsis'>
        {folderName(path) || workspace.documents}
      </span>
      <ChevronDown size={14} />
    </button>
  );
  return (
    <div className='document-row folder-row'>
      {path ? toggle : <h2>{toggle}</h2>}
      {children || (
        <button
          type='button'
          className='new-folder'
          title={t.new}
          aria-label={t.new}
          onClick={onNew}
        >
          <FolderPlus size={16} />
        </button>
      )}
    </div>
  );
}

// Navigate visible entries without intercepting keys from the action menus.
function navigate(event: KeyboardEvent<HTMLElement>) {
  const row = event.target;
  if (
    !(row instanceof HTMLButtonElement) ||
    !row.matches('[data-entry]') ||
    event.altKey ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return;
  const entries = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      'button[data-entry]:enabled'
    )
  );
  const index = entries.indexOf(row);
  const expanded = row.getAttribute('aria-expanded');
  switch (event.key) {
    case 'Home':
      entries[0]?.focus();
      break;
    case 'End':
      entries.at(-1)?.focus();
      break;
    case 'ArrowDown':
      entries[index + 1]?.focus();
      break;
    case 'ArrowUp':
      entries[index - 1]?.focus();
      break;
    case 'ArrowRight':
      if (expanded === 'false') row.click();
      else if (expanded === 'true')
        row
          .closest('.document-row')
          ?.nextElementSibling?.querySelector<HTMLButtonElement>(
            'button[data-entry]:enabled'
          )
          ?.focus();
      break;
    case 'ArrowLeft':
      if (expanded === 'true') row.click();
      else
        row
          .closest('.folder-contents')
          ?.previousElementSibling?.querySelector<HTMLButtonElement>(
            '[data-entry]'
          )
          ?.focus();
      break;
    default:
      return;
  }
  event.preventDefault();
}

// Editing replaces the active document on every keystroke. Rebuild the tree
// only when its name, format, source, position or controls change.
export const DocumentTree = memo(
  Tree,
  (a, b) =>
    a.active === b.active &&
    a.google === b.google &&
    a.open === b.open &&
    a.add === b.add &&
    a.request === b.request &&
    a.reorder === b.reorder &&
    a.folders === b.folders &&
    a.saveFolders === b.saveFolders &&
    (a.docs === b.docs ||
      (a.docs.length === b.docs.length &&
        a.docs.every((doc, i) => {
          const next = b.docs[i]!;
          return (
            doc === next ||
            (doc.id === next.id &&
              doc.githubUrl === next.githubUrl &&
              isBlankDraft(doc) === isBlankDraft(next) &&
              documentFormat(doc, doc.githubUrl) ===
                documentFormat(next, next.githubUrl) &&
              documentName(doc) === documentName(next))
          );
        })))
);

function Tree({
  docs,
  active,
  google,
  open,
  add,
  request,
  reorder,
  folders,
  saveFolders,
}: Props) {
  const nav = useRef<HTMLElement>(null);
  const focus = useRef<{ path: string; id?: string } | null>(null);
  const [action, setAction] = useState<FolderAction>();
  const [closed, setClosed] = useState<string[]>([]);
  const sorted = folders.toSorted((a, b) =>
    a.path.localeCompare(b.path, locale, { numeric: true })
  );
  const paths = new Map<string, string>();
  for (const { path, files } of sorted)
    for (const id of files) paths.set(id, path);
  const home = paths.get(active) ?? '';
  const [current, setCurrent] = useState({ active, home });
  const groups = groupByFolder(docs, (doc) => paths.get(doc.id) ?? '');
  const children = groupByFolder(sorted, (folder) => parentFolder(folder.path));

  function reveal(path: string) {
    setClosed(
      closed.filter(
        (item) => item && item !== path && !path.startsWith(item + '/')
      )
    );
  }
  if (active !== current.active || home !== current.home) {
    setCurrent({ active, home });
    reveal(home);
  }

  useLayoutEffect(() => {
    const target = focus.current;
    if (!target) return;
    focus.current = null;
    const rows =
      nav.current?.querySelectorAll<HTMLButtonElement>('[data-entry]');
    Array.from(rows ?? [])
      .find(({ dataset }) =>
        target.id ? dataset.file === target.id : dataset.folder === target.path
      )
      ?.focus();
  }, [folders, action]);

  function save(next: Folder[], path: string, id?: string) {
    focus.current = { path, id };
    reveal(path);
    saveFolders(next);
    setAction(undefined);
  }
  function move(id: string, path: string) {
    save(moveToFolder(folders, id, path), path, id);
  }

  function drop(id: string, path: string, gap?: number) {
    const to = insertionIndex(docs, id, groups.get(path) ?? [], gap);
    if (to === undefined) return;
    reorder(id, to);
    move(id, path);
  }

  function branch(path: string, depth: number) {
    const expanded = !closed.includes(path);
    const name = path ? folderName(path) : workspace.documents;
    const files = groups.get(path) ?? [];
    const subfolders = children.get(path) ?? [];
    const empty = !files.length && !subfolders.length;
    return (
      <div className='folder' key={path}>
        <FolderRow
          path={path}
          expanded={expanded}
          onToggle={() =>
            setClosed(
              expanded
                ? [...closed, path]
                : closed.filter((item) => item !== path)
            )
          }
          onNew={() => setAction({ mode: 'new', path })}
        >
          {path && (
            <Dropdown
              className='document-actions'
              align='right'
              scrollBoundary='.nav-scroll'
              label={formatMessage(workspace.documentActions, {
                title: name,
              })}
              trigger={<Ellipsis size={16} />}
            >
              <button type='button' onClick={() => add(makeDocument(), path)}>
                <FilePlus2 />
                {workspace.newDocument}
              </button>
              <button
                type='button'
                onClick={() => setAction({ mode: 'new', path })}
              >
                <FolderPlus />
                {t.new}
              </button>
              <button
                type='button'
                onClick={() => setAction({ mode: 'rename', path })}
              >
                <PenLine />
                {workspace.rename}
              </button>
              {folders.length > 1 && (
                <button
                  type='button'
                  onClick={() => setAction({ mode: 'move', path })}
                >
                  <FolderInput />
                  {t.move}
                </button>
              )}
              <hr />
              <button
                type='button'
                className='danger'
                disabled={!empty}
                title={empty ? undefined : t.notEmpty}
                onClick={() =>
                  save(
                    folders.filter((item) => item.path !== path),
                    parentFolder(path)
                  )
                }
              >
                <Trash2 />
                {editor.delete}
                {!empty && <small>{t.full}</small>}
              </button>
            </Dropdown>
          )}
        </FolderRow>
        {expanded && (!path || !empty) && (
          <fieldset
            className='folder-contents'
            aria-label={name}
            style={{ '--level': depth + 1 } as CSSProperties}
          >
            {!path && google && (
              <GoogleTabs key={google.file?.doc.id} google={google} />
            )}
            {subfolders.map((folder) => branch(folder.path, depth + 1))}
            {!!files.length && (
              <DocumentList
                docs={files}
                active={active}
                open={open}
                request={request}
                reorder={(id, to) => reorder(id, docs.indexOf(files[to]!))}
                path={path}
                drop={folders.length ? drop : undefined}
                move={(file) => setAction({ mode: 'move', path, file })}
              />
            )}
          </fieldset>
        )}
      </div>
    );
  }

  return (
    <nav
      className='documents'
      ref={nav}
      aria-label={workspace.documents}
      onKeyDownCapture={navigate}
    >
      {branch('', 0)}
      {action &&
        createPortal(
          <FolderDialog
            action={action}
            folders={sorted}
            close={() => setAction(undefined)}
            save={save}
            move={move}
          />,
          document.body
        )}
    </nav>
  );
}

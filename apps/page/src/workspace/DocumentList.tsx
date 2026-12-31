import { useLayoutEffect, useRef, useState } from 'react';
import { CodeBracketIcon, DocumentTextIcon } from '@heroicons/react/16/solid';
import { Ellipsis, FolderInput, PenLine, Trash2 } from 'lucide-react';
import { formatMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { Dropdown } from '../editor/Surfaces';
import { documentName } from '../library/documentName';
import { documentFormat, isBlankDraft } from '../library/documents';
import { githubFile } from '../library/github';
import type { PageDocument } from '../library/storage';
import { GitHubMark } from './BrandMarks';
import { folders, workspace } from './messages.en-US';
import { useDocumentDrag } from './useDocumentDrag';

type Props = {
  docs: readonly PageDocument[];
  active: string;
  open: (id: string) => void;
  request: (mode: 'delete' | 'rename', id: string) => void;
  path: string;
  drop?: (id: string, path: string, index?: number) => void;
  move: (file: { id: string; title: string }) => void;
  reorder: (id: string, to: number) => void;
};

export function DocumentList({
  docs,
  active,
  open,
  request,
  reorder,
  path,
  drop,
  move: requestMove,
}: Props) {
  const [announcement, announce] = useState('');
  const focus = useRef<HTMLButtonElement | null>(null);
  const sortable = docs.length > 1;

  const drag = useDocumentDrag(docs, path, move, drop);

  useLayoutEffect(() => {
    const row = focus.current;
    if (!row) return;
    focus.current = null;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }, [docs]);

  function move(from: number, to: number, row: HTMLButtonElement) {
    const item = docs[from];
    if (!item || from === to || !docs[to]) return;
    if (document.activeElement === row) focus.current = row;
    reorder(item.id, to);
    announce(
      formatMessage(workspace.moved, {
        title: documentName(item),
        position: to + 1,
        count: docs.length,
      })
    );
  }

  return (
    <>
      <div
        className='document-list'
        data-list={path}
        data-sortable={sortable || !!drop || undefined}
      >
        {docs.map((item, index) => {
          const title = documentName(item);
          const github =
            typeof item.githubUrl === 'string'
              ? githubFile(item.githubUrl)
              : undefined;
          const format = documentFormat(item, github?.name);
          const type = format ? workspace[format] : workspace.page;
          const label = formatMessage(workspace.fileInfo, {
            title,
            type: github ? workspace.github + ' · ' + type : type,
          });
          return (
            <div
              className='document-row'
              key={item.id}
              data-shift={drag.shift(index)}
            >
              <button
                type='button'
                data-entry=''
                data-file={item.id}
                aria-label={label}
                aria-current={item.id === active ? 'page' : undefined}
                aria-keyshortcuts={
                  sortable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined
                }
                title={sortable ? label + '\n' + workspace.reorder : label}
                onPointerDown={(e) => drag.start(e, index)}
                onClick={(e) => {
                  if (!e.detail || !drag.dragged()) open(item.id);
                }}
                onKeyDown={(e) => {
                  if (!sortable || !e.altKey || drag.busy()) return;
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  move(
                    index,
                    index + (e.key === 'ArrowUp' ? -1 : 1),
                    e.currentTarget
                  );
                }}
              >
                <span className='document-grip' aria-hidden='true'>
                  {github ? (
                    <GitHubMark />
                  ) : format === 'mdx' || format === 'md' ? (
                    <CodeBracketIcon className='inline-icon' />
                  ) : (
                    <DocumentTextIcon className='inline-icon' />
                  )}
                </span>
                <span className='ellipsis'>{title}</span>
                {format && <small className='file-type'>{type}</small>}
              </button>
              {isBlankDraft(item) && (
                <span className='document-actions delete-blank'>
                  <button
                    type='button'
                    aria-label={workspace.deleteBlank}
                    title={workspace.deleteBlank}
                    onClick={() => request('delete', item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              )}
              <Dropdown
                className='document-actions'
                align='right'
                scrollBoundary='.nav-scroll'
                label={formatMessage(workspace.documentActions, { title })}
                trigger={<Ellipsis size={16} />}
              >
                <button
                  type='button'
                  onClick={() => request('rename', item.id)}
                >
                  <PenLine />
                  {workspace.rename}
                </button>
                {drop && (
                  <button
                    type='button'
                    onClick={() => requestMove({ id: item.id, title })}
                  >
                    <FolderInput />
                    {folders.move}
                  </button>
                )}
                <hr />
                <button
                  type='button'
                  className='danger'
                  onClick={() => request('delete', item.id)}
                >
                  <Trash2 />
                  {editor.delete}
                </button>
              </Dropdown>
            </div>
          );
        })}
      </div>
      <output className='order-status'>{announcement}</output>
    </>
  );
}

import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { DocumentTextIcon } from '@heroicons/react/16/solid';
import { Ellipsis, GripVertical, Trash2 } from 'lucide-react';
import { formatMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { Dropdown } from '../editor/Surfaces';
import { documentName } from '../library/documentName';
import type { PageDocument } from '../library/storage';
import { workspace } from './messages.en-US';

type Props = {
  docs: readonly PageDocument[];
  active: string;
  open: (id: string) => void;
  requestDelete: (id: string) => void;
  reorder: (id: string, to: number) => void;
};

type Preview = { from: number; to: number };

function shift(index: number, preview?: Preview) {
  if (!preview) return;
  const { from, to } = preview;
  if (index === from) return 'dragging';
  if (from < index && index <= to) return 'up';
  if (to <= index && index < from) return 'down';
}

// Typing replaces the active document on every edit. Only its name, position
// and active state affect the list, so keep the existing rows for body edits.
export const DocumentList = memo(
  DocumentRows,
  (a, b) =>
    a.active === b.active &&
    a.open === b.open &&
    a.requestDelete === b.requestDelete &&
    a.reorder === b.reorder &&
    (a.docs === b.docs ||
      (a.docs.length === b.docs.length &&
        a.docs.every((doc, i) => {
          const next = b.docs[i]!;
          return (
            doc === next ||
            (doc.id === next.id && documentName(doc) === documentName(next))
          );
        })))
);

function DocumentRows({ docs, active, open, requestDelete, reorder }: Props) {
  const [preview, setPreview] = useState<Preview>();
  const [announcement, announce] = useState('');
  const cancelDrag = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  const focus = useRef<HTMLButtonElement | null>(null);
  const sortable = docs.length > 1;

  useLayoutEffect(() => () => cancelDrag.current?.(), [docs.length]);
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

  function start(e: PointerEvent<HTMLButtonElement>, from: number) {
    if (e.button !== 0 || !e.isPrimary || cancelDrag.current) return;
    dragged.current = false;
    if (!sortable) return;
    const row: HTMLButtonElement = e.currentTarget;
    const container = row.parentElement!;
    const list = container.parentElement!;
    const scroll = row.closest<HTMLElement>('.nav-scroll')!;
    const { pointerId, clientX, clientY } = e;
    const grab = clientY - row.getBoundingClientRect().top;
    const listeners = new AbortController();
    const { signal } = listeners;
    let frame = 0;
    let to: number | undefined;

    function cancel() {
      listeners.abort();
      cancelAnimationFrame(frame);
      cancelDrag.current = null;
      container.style.removeProperty('--drag-y');
      setPreview(undefined);
    }

    // Only the visual positions change during a drag. The DOM and saved order
    // stay put until release, so cancelling never needs to undo a move.
    function track(x: number, y: number, scrolling: boolean) {
      cancelAnimationFrame(frame);
      const clip = scroll.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (
        x < clip.left ||
        x > clip.right ||
        y < Math.max(box.top - 12, clip.top) ||
        y > Math.min(box.bottom + 12, clip.bottom)
      ) {
        to = undefined;
        setPreview(undefined);
        return;
      }
      const height = box.height / docs.length;
      const top = Math.min(
        box.height - height,
        Math.max(0, y - box.top - grab)
      );
      const index = Math.round(top / height);
      container.style.setProperty('--drag-y', top - from * height + 'px');
      if (index !== to) {
        to = index;
        setPreview({ from, to });
      }
      const step =
        y < clip.top + 28 && box.top < clip.top
          ? -7
          : y > clip.bottom - 28 && box.bottom > clip.bottom
            ? 7
            : 0;
      if (scrolling && step) {
        frame = requestAnimationFrame(() => {
          scroll.scrollTop += step;
          track(x, y, true);
        });
      }
    }

    row.setPointerCapture(pointerId);
    cancelDrag.current = cancel;
    row.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== pointerId) return;
        const { clientX: x, clientY: y } = event;
        if (!dragged.current && Math.hypot(x - clientX, y - clientY) < 5)
          return;
        dragged.current = true;
        track(x, y, true);
      },
      { signal }
    );
    row.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== pointerId) return;
        if (dragged.current) track(event.clientX, event.clientY, false);
        cancel();
        if (to !== undefined) move(from, to, row);
      },
      { signal }
    );
    row.addEventListener('lostpointercapture', cancel, { signal });
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          dragged.current = true;
          cancel();
        }
      },
      { signal }
    );
  }

  return (
    <nav aria-label={workspace.documents}>
      <h2>{workspace.documents}</h2>
      <div className='document-list' data-sortable={sortable || undefined}>
        {docs.map((item, index) => {
          const title = documentName(item);
          return (
            <div
              className='document-row'
              key={item.id}
              data-shift={shift(index, preview)}
            >
              <button
                type='button'
                aria-current={item.id === active ? 'page' : undefined}
                aria-keyshortcuts={
                  sortable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined
                }
                title={sortable ? workspace.reorder : undefined}
                onPointerDown={(e) => start(e, index)}
                onClick={(e) => {
                  if (!e.detail || !dragged.current) open(item.id);
                }}
                onKeyDown={(e) => {
                  if (!sortable || !e.altKey || cancelDrag.current) return;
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
                  <DocumentTextIcon className='inline-icon' />
                  {sortable && <GripVertical size={16} />}
                </span>
                <span className='ellipsis'>{title}</span>
              </button>
              <Dropdown
                className='document-actions'
                align='right'
                scrollBoundary='.nav-scroll'
                label={formatMessage(workspace.documentActions, { title })}
                trigger={<Ellipsis size={16} />}
              >
                <button
                  type='button'
                  className='danger'
                  onClick={() => requestDelete(item.id)}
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
    </nav>
  );
}

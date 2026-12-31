import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { trackDrag } from '../editor/drag';
import { listPosition } from './listDrag';

type Destination = { path: string; index?: number };
type Preview = { from: number; to?: number };

function shift(index: number, preview?: Preview) {
  if (!preview) return;
  const { from, to } = preview;
  if (index === from) return to === undefined ? 'leaving' : 'dragging';
  if (to === undefined) return;
  if (from < index && index <= to) return 'up';
  if (to <= index && index < from) return 'down';
}

// Resolve the element under the pointer, since capture sends all events to
// the source. The gutter beside a nested list leads back to its ancestors.
function dropTarget(area: HTMLElement, x: number, y: number) {
  const hit = document.elementFromPoint(x, y);
  if (!hit || !area.contains(hit)) return;
  if (
    hit === area &&
    y >= area.firstElementChild!.getBoundingClientRect().bottom
  ) {
    // Even a tree with only nested files has a final top-level drop zone.
    return area.querySelector<HTMLElement>('[data-list=""]') ?? area;
  }
  const list = hit.closest<HTMLElement>('[data-list]');
  if (!list) return hit.closest<HTMLElement>('[data-folder]');

  let branch = list.closest('.folder');
  let row = list.firstElementChild;
  let target = list;
  while (branch && row && x < row.getBoundingClientRect().left) {
    row = branch.firstElementChild;
    branch = branch.parentElement?.closest('.folder') ?? null;
    if (branch) target = branch.querySelector<HTMLElement>('[data-folder]')!;
  }
  return target;
}

export function useDocumentDrag(
  docs: readonly { id: string }[],
  path: string,
  reorder: (from: number, to: number, row: HTMLButtonElement) => void,
  drop?: (id: string, path: string, index?: number) => void
) {
  const [preview, setPreview] = useState<Preview>();
  const cancel = useRef<(() => void) | null>(null);
  const dragged = useRef(false);
  useLayoutEffect(() => () => cancel.current?.(), [docs, path]);

  function start(event: PointerEvent<HTMLButtonElement>, from: number) {
    if (event.button !== 0 || !event.isPrimary || cancel.current) return;
    dragged.current = false;
    if (docs.length < 2 && !drop) return;
    const row = event.currentTarget;
    const container = row.parentElement!;
    const area = row.closest<HTMLElement>('.documents')!;
    const viewport = area.closest<HTMLElement>('.nav-scroll')!;
    const grab = event.clientY - row.getBoundingClientRect().top;
    let marker: HTMLElement | undefined;

    function clear() {
      marker?.removeAttribute('data-drop');
      marker?.removeAttribute('data-insert');
      marker = undefined;
      container.style.removeProperty('--drag-y');
    }

    function show(to?: number) {
      setPreview((prev) => (prev && prev.to === to ? prev : { from, to }));
    }

    cancel.current = trackDrag<Destination>(row, event.nativeEvent, {
      area,
      viewport,
      preview(point, inside) {
        clear();
        const target = inside && dropTarget(area, point.x, point.y);
        if (!target) {
          setPreview(undefined);
          return;
        }

        const list = target.dataset.list;
        if (list !== undefined) {
          const box = target.getBoundingClientRect();
          const count = target.childElementCount;
          const { top, index } = listPosition(
            point.y - box.top,
            box.height,
            count,
            list === path ? grab : undefined
          );
          if (list === path) {
            container.style.setProperty(
              '--drag-y',
              top - from * (box.height / count) + 'px'
            );
            show(index);
          } else {
            marker = target.children[Math.min(index, count - 1)] as HTMLElement;
            marker.dataset.insert = index === count ? 'after' : 'before';
            show();
          }
          return { path: list, index };
        }

        const folder = target === area ? '' : target.dataset.folder;
        if (folder === undefined || folder === path) {
          setPreview(undefined);
          return;
        }
        marker = target;
        if (target === area) marker.dataset.insert = 'after';
        else marker.dataset.drop = '';
        show();
        return { path: folder };
      },
      finish(wasDragged, destination) {
        cancel.current = null;
        dragged.current = wasDragged;
        clear();
        setPreview(undefined);
        if (!destination) return;
        if (destination.path !== path)
          drop?.(docs[from]!.id, destination.path, destination.index);
        else if (destination.index !== undefined)
          reorder(from, destination.index, row);
      },
    });
  }

  return {
    start,
    shift: (index: number) => shift(index, preview),
    busy: () => !!cancel.current,
    dragged: () => dragged.current,
  };
}

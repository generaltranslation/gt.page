import {
  NodeSelection,
  Plugin,
  type EditorState,
  type Transaction,
} from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { trackDrag } from './drag.ts';
import { schema } from './schema.ts';

// Move the image at from into the gap at to, both in the current document.
// The two positions beside the image leave it where it is.
export function moveImage(
  state: EditorState,
  from: number,
  to: number
): Transaction | undefined {
  const node = state.doc.nodeAt(from);
  if (node?.type !== schema.nodes.image) return;
  const end = from + node.nodeSize;
  if (to >= from && to <= end) return;
  const tr = state.tr.deleteRange(from, end);
  const pos = tr.mapping.map(to);
  tr.insert(pos, node);
  return tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView();
}

function blockBox(view: EditorView, pos: number) {
  const dom = view.nodeDOM(pos);
  return dom instanceof HTMLElement ? dom.getBoundingClientRect() : undefined;
}

// Find the closest gap that accepts an image. Prefer the innermost block, so
// an image can move into a quote or component, then fall back to its parents.
function dropGap(view: EditorView, x: number, y: number) {
  const box = view.dom.getBoundingClientRect();
  const hit = view.posAtCoords({
    left: Math.max(box.left + 1, Math.min(box.right - 1, x)),
    top: Math.max(box.top + 1, Math.min(box.bottom - 1, y)),
  });
  if (!hit) return;
  const { doc } = view.state;
  const { image } = schema.nodes;

  function beside(pos: number) {
    const $pos = doc.resolve(pos);
    const bounds = blockBox(view, pos);
    if (!bounds || !$pos.nodeAfter) return;
    const after = y > (bounds.top + bounds.bottom) / 2;
    const index = $pos.index() + (after ? 1 : 0);
    if ($pos.parent.canReplaceWith(index, index, image))
      return after ? pos + $pos.nodeAfter.nodeSize : pos;
  }

  if (hit.inside >= 0) {
    const node = doc.nodeAt(hit.inside);
    if (node?.isBlock && node.isLeaf) {
      const gap = beside(hit.inside);
      if (gap !== undefined) return gap;
    }
  }
  const $hit = doc.resolve(hit.pos);
  const index = $hit.index();
  if (!$hit.parentOffset || !$hit.parent.isTextblock) {
    if ($hit.parent.canReplaceWith(index, index, image)) return hit.pos;
  }
  for (let depth = $hit.depth; depth > 0; depth--) {
    const gap = beside($hit.before(depth));
    if (gap !== undefined) return gap;
  }
}

function showGap(
  view: EditorView,
  viewport: HTMLElement,
  line: HTMLElement,
  pos: number
) {
  const $pos = view.state.doc.resolve(pos);
  const before =
    $pos.nodeBefore && blockBox(view, pos - $pos.nodeBefore.nodeSize);
  const after = $pos.nodeAfter && blockBox(view, pos);
  const box = after ?? before;
  if (!box) return;
  const y =
    before && after
      ? (before.bottom + after.top) / 2
      : after
        ? after.top - 6
        : box.bottom + 6;
  const { top, bottom } = viewport.getBoundingClientRect();
  if (y < top || y > bottom) return;
  line.style.width = box.width + 'px';
  line.style.translate = `${box.left}px ${y - 1.5}px`;
  line.hidden = false;
}

function scroller(view: EditorView) {
  let area: HTMLElement = view.dom;
  while (area.parentElement) {
    const viewport = area.parentElement;
    if (/auto|scroll/.test(getComputedStyle(viewport).overflowY))
      return { area, viewport };
    area = viewport;
  }
  return { area: view.dom, viewport: document.documentElement };
}

// Browsers shrink or fade the native drag image. Follow the pointer with a
// full-size copy instead, and mark the gap where the image will land.
function startDrag(
  view: EditorView,
  image: HTMLImageElement,
  from: number,
  event: PointerEvent,
  done: () => void
) {
  const box = image.getBoundingClientRect();
  const grab = { x: event.clientX - box.left, y: event.clientY - box.top };
  const line = document.createElement('div');
  line.className = 'image-drop';
  let ghost: HTMLImageElement | undefined;
  const { area, viewport } = scroller(view);

  function lift() {
    ghost = document.createElement('img');
    ghost.src = image.currentSrc || image.src;
    ghost.alt = '';
    ghost.className = 'image-ghost';
    ghost.style.width = box.width + 'px';
    ghost.style.height = box.height + 'px';
    document.body.append(ghost, line);
    image.dataset.dragging = '';
    return ghost;
  }

  return trackDrag<number>(image, event, {
    area,
    viewport,
    preview({ x, y }, inside) {
      ghost ??= lift();
      ghost.style.translate = `${x - grab.x}px ${y - grab.y}px`;
      line.hidden = true;
      const gap = inside ? dropGap(view, x, y) : undefined;
      if (gap === undefined || !moveImage(view.state, from, gap)) return;
      showGap(view, viewport, line, gap);
      return gap;
    },
    finish(_dragged, gap) {
      done();
      ghost?.remove();
      line.remove();
      delete image.dataset.dragging;
      if (gap === undefined || !view.editable) return;
      const tr = moveImage(view.state, from, gap);
      if (!tr) return;
      view.focus();
      view.dispatch(tr.setMeta('uiEvent', 'drop'));
    },
  });
}

export function imageDrag() {
  let cancel: (() => void) | undefined;
  return new Plugin({
    view: () => ({
      // Positions and the captured element belong to the starting document.
      update(view, prev) {
        if (view.state.doc !== prev.doc) cancel?.();
      },
      destroy() {
        cancel?.();
      },
    }),
    props: {
      handleDOMEvents: {
        pointerdown(view, event) {
          const image = event.target;
          // Touch keeps the native long press, so a swipe can still scroll.
          if (
            cancel ||
            !view.editable ||
            event.button !== 0 ||
            event.ctrlKey ||
            event.shiftKey ||
            !event.isPrimary ||
            event.pointerType === 'touch' ||
            !(image instanceof HTMLImageElement)
          )
            return false;
          const from = view.posAtDOM(image, 0);
          if (
            view.state.doc.nodeAt(from)?.type !== schema.nodes.image ||
            view.nodeDOM(from) !== image
          )
            return false;
          cancel = startDrag(view, image, from, event, () => {
            cancel = undefined;
          });
          return false;
        },
        // Select the image here and keep the browser from starting its own
        // drag or a text selection.
        mousedown(view, event) {
          if (!cancel || !(event.target instanceof HTMLImageElement))
            return false;
          event.preventDefault();
          const { doc, tr } = view.state;
          const from = view.posAtDOM(event.target, 0);
          view.focus();
          view.dispatch(
            tr
              .setSelection(NodeSelection.create(doc, from))
              .setMeta('pointer', true)
          );
          return true;
        },
      },
    },
  });
}

type Point = { x: number; y: number };
type Bounds = Pick<DOMRect, 'top' | 'bottom' | 'left' | 'right'>;

function contains(box: Bounds, { x, y }: Point) {
  return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
}

// Keep both hit testing and edge scrolling inside the visible part of the
// drag area. The viewport can also contain unrelated content on either end.
export function dragScroll(point: Point, area: Bounds, viewport: Bounds) {
  if (!contains(area, point) || !contains(viewport, point)) return;
  if (point.y < viewport.top + 28 && area.top < viewport.top)
    return Math.max(-7, area.top - viewport.top);
  if (point.y > viewport.bottom - 28 && area.bottom > viewport.bottom)
    return Math.min(7, area.bottom - viewport.bottom);
  return 0;
}

// Equal-height lists have N row positions for sorting, but N + 1 gaps
// when inserting an item from another list.
export function listPosition(
  offset: number,
  height: number,
  count: number,
  grab?: number
) {
  if (!count || height <= 0) return { top: 0, index: 0 };
  const row = height / count;
  const end = grab === undefined ? height : height - row;
  const top = Math.max(0, Math.min(end, offset - (grab ?? 0)));
  return { top, index: Math.round(top / row) };
}

type DragOptions<T> = {
  area: HTMLElement;
  viewport: HTMLElement;
  preview: (point?: Point) => T | undefined;
  finish: (dragged: boolean, drop?: T) => void;
};

// Capture on the original control so a press remains a click until the
// threshold is crossed. Only a release over a live target commits a drop.
export function trackDrag<T>(
  control: HTMLElement,
  start: PointerEvent,
  { area, viewport, preview, finish }: DragOptions<T>
) {
  const { pointerId, clientX, clientY } = start;
  const listeners = new AbortController();
  const { signal } = listeners;
  let frame = 0;
  let dragged = false;
  let point = { x: clientX, y: clientY };

  function update() {
    cancelAnimationFrame(frame);
    const step = dragScroll(
      point,
      area.getBoundingClientRect(),
      viewport.getBoundingClientRect()
    );
    if (step) {
      frame = requestAnimationFrame(() => {
        const before = viewport.scrollTop;
        viewport.scrollTop += step;
        if (viewport.scrollTop !== before) update();
      });
    }
    return preview(step === undefined ? undefined : point);
  }

  function end(drop?: T) {
    listeners.abort();
    cancelAnimationFrame(frame);
    finish(dragged, drop);
  }
  function cancel() {
    end();
  }

  control.setPointerCapture(pointerId);
  control.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId !== pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (!dragged && Math.hypot(x - clientX, y - clientY) < 5) return;
      dragged = true;
      point = { x, y };
      update();
    },
    { signal }
  );
  control.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== pointerId) return;
      point = { x: event.clientX, y: event.clientY };
      end(dragged ? update() : undefined);
    },
    { signal }
  );
  control.addEventListener('pointercancel', cancel, { signal });
  control.addEventListener('lostpointercapture', cancel, { signal });
  viewport.addEventListener(
    'scroll',
    () => {
      if (dragged) update();
    },
    { signal }
  );
  window.addEventListener('blur', cancel, { signal });
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dragged = true;
        cancel();
      }
    },
    { signal }
  );
  return cancel;
}

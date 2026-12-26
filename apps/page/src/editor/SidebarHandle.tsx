import { useRef, type PointerEvent, type RefObject } from 'react';
import { resizedWidth, widthRange, type Panel } from './sidebar.ts';
import { countMessage, formatMessage } from './locale.ts';
import { panels } from './messages.en-US.ts';

type Props = {
  panel: Panel;
  layout: RefObject<HTMLDivElement | null>;
  width: number;
  onResize: (width: number | null) => void;
};

export function SidebarHandle({ panel, layout, width, onResize }: Props) {
  const drag = useRef<{ id: number; x: number; start: number } | null>(null);
  const { min, max } = widthRange(panel, window.innerWidth);
  const name = panels[panel];

  // Keep pointer movement out of the editor's React tree, storage and frame bridge.
  function show(value: number) {
    layout.current?.style.setProperty('--' + panel + '-width', value + 'px');
  }
  function move(event: PointerEvent<HTMLDivElement>, finish: boolean) {
    const current = drag.current;
    if (event.pointerId !== current?.id) return;
    const next = resizedWidth(
      panel,
      current.start,
      event.clientX - current.x,
      window.innerWidth
    );
    show(next);
    if (finish) {
      drag.current = null;
      if (next !== current.start) onResize(next);
    }
  }
  function cancel() {
    if (!drag.current) return;
    drag.current = null;
    show(width);
  }
  return (
    <div
      className='sidebar-handle'
      data-panel={panel}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- This is a focusable splitter, not a thematic break.
      role='separator'
      tabIndex={0}
      aria-label={formatMessage(panels.resize, { panel: name })}
      aria-orientation='vertical'
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={countMessage(width, panels.width)}
      title={formatMessage(panels.reset, { panel: name })}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, start: width };
      }}
      onPointerMove={(event) => move(event, false)}
      onPointerUp={(event) => move(event, true)}
      onLostPointerCapture={cancel}
      onPointerCancel={cancel}
      onDoubleClick={() => onResize(null)}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 32 : 8;
        switch (event.key) {
          case 'ArrowLeft':
          case 'ArrowRight':
            onResize(
              resizedWidth(
                panel,
                width,
                event.key === 'ArrowLeft' ? -step : step,
                window.innerWidth
              )
            );
            break;
          case 'Home':
            onResize(min);
            break;
          case 'End':
            onResize(max);
            break;
          case 'Enter':
            onResize(null);
            break;
          default:
            return;
        }
        event.preventDefault();
      }}
    />
  );
}

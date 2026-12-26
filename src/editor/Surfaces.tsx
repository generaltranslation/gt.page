import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ChevronDown } from 'lucide-react';

export function focusInput(input: HTMLInputElement | null) {
  input?.focus();
}

type ModalProps = {
  label: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit: (value: string | null) => void;
};

const submitButton = 'button[type="submit"]:enabled';

export function Modal({ label, children, onClose, onSubmit }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    // Let showModal focus the command directly, skipping Close and Cancel.
    const target = dialog.querySelector<HTMLInputElement | HTMLButtonElement>(
      'input:not([type="hidden"]):enabled, ' + submitButton
    );
    if (target) target.autofocus = true;
    dialog.showModal();
    if (target instanceof HTMLInputElement) target.select();
    // Restore focus to the opener even when React unmounts us after submit.
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      closedby='any'
      onCancel={(e) => {
        // Clear the mode on Escape before the deferred native close event.
        e.preventDefault();
        onClose();
      }}
      onClose={(e) => {
        if (!e.currentTarget.open) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        // Holding Enter on the opener must never confirm the next command.
        if (e.repeat) e.preventDefault();
        // Clicking non-interactive content leaves focus on the dialog itself.
        else if (e.target === e.currentTarget) {
          e.preventDefault();
          e.currentTarget
            .querySelector<HTMLButtonElement>(submitButton)
            ?.click();
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(e.submitter?.getAttribute('value') ?? null);
        }}
      >
        {children}
      </form>
    </dialog>
  );
}

type PickerProps = Omit<
  ComponentProps<'select'>,
  'children' | 'multiple' | 'size'
> & {
  editable?: false;
  options: readonly { value: string | number; label: string }[];
};

type NumericPickerProps = {
  editable: true;
  'aria-label': string;
  className?: string;
  disabled?: boolean;
  value: number | '';
  options: readonly { value: number; label: string }[];
  validate: (value: number) => boolean;
  hint: string;
  onChange: (value: number) => void;
  onDismiss: () => void;
};

export function Picker(props: PickerProps | NumericPickerProps) {
  if (props.editable) return <NumericPicker {...props} />;
  const { className, options, ...select } = props;
  return (
    <span className={className ? 'gt-picker ' + className : 'gt-picker'}>
      <select {...select}>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={14} aria-hidden='true' />
    </span>
  );
}

// An editable picker keeps focus in the field while navigating presets.
// The top layer lets the list extend past a horizontally scrolling toolbar.
function NumericPicker({
  'aria-label': label,
  className,
  disabled,
  value,
  options,
  validate,
  hint,
  onChange,
  onDismiss,
}: NumericPickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string>();
  const [active, setActive] = useState(-1);
  const open = draft !== undefined;
  const selected = options.findIndex((item) => item.value === value);

  useLayoutEffect(() => {
    if (!open) return;
    const field = input.current!;
    const panel = list.current!;
    if (typeof panel.showPopover === 'function') panel.showPopover();
    function position() {
      const rect = field.getBoundingClientRect();
      panel.style.top = rect.bottom + 4 + 'px';
      panel.style.left =
        Math.max(
          4,
          Math.min(rect.left, window.innerWidth - panel.offsetWidth - 4)
        ) + 'px';
      panel.style.maxHeight = window.innerHeight - rect.bottom - 12 + 'px';
    }
    position();
    window.addEventListener('resize', position);
    document.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    const index = active < 0 ? selected : active;
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [active, selected, open]);

  return (
    <span className={className ? 'gt-picker ' + className : 'gt-picker'}>
      <input
        ref={input}
        role='combobox'
        inputMode='decimal'
        autoComplete='off'
        title={hint}
        aria-label={label}
        aria-autocomplete='list'
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={active >= 0 ? id + '-' + active : undefined}
        disabled={disabled}
        value={draft ?? value}
        onFocus={(e) => {
          e.currentTarget.select();
          setDraft(String(value));
        }}
        onMouseDown={(e) => {
          if (!open && e.button === 0) {
            // WebKit otherwise places the caret after the focus handler.
            e.preventDefault();
            e.currentTarget.focus();
          }
        }}
        onBlur={(e) => {
          e.currentTarget.setCustomValidity('');
          setDraft(undefined);
          setActive(-1);
        }}
        onChange={(e) => {
          e.currentTarget.setCustomValidity('');
          setDraft(e.currentTarget.value);
          setActive(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const { key, currentTarget } = e;
          if (key === 'ArrowDown' || key === 'ArrowUp') {
            e.preventDefault();
            const current =
              options[active]?.value ?? Number(currentTarget.value);
            const next =
              key === 'ArrowDown'
                ? options.findIndex((item) => item.value > current)
                : options.findLastIndex((item) => item.value < current);
            setActive(
              next >= 0 ? next : key === 'ArrowDown' ? 0 : options.length - 1
            );
          } else if (key === 'Escape') {
            e.preventDefault();
            onDismiss();
          } else if (key === 'Enter' || key === 'Tab') {
            if (key === 'Enter') e.preventDefault();
            const text = currentTarget.value.trim();
            const next =
              options[active]?.value ??
              (/^\d+\.?\d*$/.test(text) ? Number(text) : NaN);
            if (active >= 0 || text !== String(value)) {
              if (!validate(next)) {
                if (key === 'Enter') {
                  currentTarget.setCustomValidity(hint);
                  currentTarget.reportValidity();
                  currentTarget.select();
                }
                return;
              }
              onChange(next);
            }
            if (key === 'Enter') onDismiss();
          }
        }}
      />
      {open && (
        <div
          id={id}
          ref={list}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A native select takes focus away from the editable combobox.
          role='listbox'
          tabIndex={-1}
          aria-label={label}
          popover='manual'
          className='picker-list'
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map((item, index) => (
            <button
              type='button'
              tabIndex={-1}
              key={item.value}
              id={id + '-' + index}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Focus stays on the input via aria-activedescendant.
              role='option'
              aria-selected={index === selected}
              data-active={index === active || undefined}
              onClick={() => {
                onChange(item.value);
                onDismiss();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

export function navigateList(
  e: KeyboardEvent<HTMLElement>,
  list = e.currentTarget
) {
  if (e.nativeEvent.isComposing) return;
  const { key } = e;
  if (key === 'Enter' && e.repeat) e.preventDefault();
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(key)) return;
  // Preserve native caret navigation in text fields.
  if (e.target instanceof HTMLInputElement && (key === 'Home' || key === 'End'))
    return;
  e.preventDefault();
  const items = Array.from(
    list.querySelectorAll<HTMLElement>('button:enabled, input:enabled')
  );
  const index = items.findIndex((item) => item === document.activeElement);
  switch (key) {
    case 'Home':
      items[0]?.focus();
      break;
    case 'End':
      items.at(-1)?.focus();
      break;
    case 'ArrowDown':
      (items[index + 1] ?? items[0])?.focus();
      break;
    case 'ArrowUp':
      (items[index - 1] ?? items.at(-1))?.focus();
      break;
  }
}

// A non-modal inspector can contain form controls. Native popovers keep
// their tab order after the trigger and restore focus on Escape.
export function Popover({
  children,
  onDismiss,
  ...props
}: Pick<
  ComponentProps<'section'>,
  'id' | 'className' | 'children' | 'aria-label' | 'ref'
> & {
  onDismiss: () => void;
}) {
  return (
    <section
      {...props}
      popover='auto'
      onToggle={(event) => {
        if (event.newState === 'closed') onDismiss();
      }}
    >
      {children}
    </section>
  );
}

type DropdownProps = {
  trigger: ReactNode;
  children: ReactNode;
  label?: string;
  className?: string;
  buttonClassName?: string;
  align?: 'left' | 'right';
  scrollBoundary?: string;
};

export function Dropdown({
  trigger,
  children,
  label,
  className,
  buttonClassName,
  align = 'left',
  scrollBoundary,
}: DropdownProps) {
  const [start, setStart] = useState<'first' | 'last'>();
  const open = start !== undefined;
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!start) return;
    const menu = panel.current!;
    const bounds =
      scrollBoundary && menu.closest(scrollBoundary)?.getBoundingClientRect();
    if (bounds) {
      // Choose a side before focus can scroll the trigger out from under the pointer.
      const rect = button.current!.getBoundingClientRect();
      const below = bounds.bottom - rect.bottom;
      menu.toggleAttribute(
        'data-above',
        below < menu.offsetHeight + 7 && rect.top - bounds.top > below
      );
    }
    const items = menu.querySelectorAll<HTMLButtonElement>('button:enabled');
    items[start === 'first' ? 0 : items.length - 1]?.focus();
  }, [start, scrollBoundary]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: MouseEvent | FocusEvent) {
      const target = event.target;
      if (!(target instanceof Node) || button.current?.contains(target)) return;
      if (panel.current?.contains(target)) {
        if (event.type === 'focusin') return;
        // A dialog opened by this action should restore focus to the trigger.
        button.current?.focus();
      }
      setStart(undefined);
    }
    const close = () => setStart(undefined);
    document.addEventListener('click', dismiss, true);
    window.addEventListener('blur', close);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('click', dismiss, true);
      window.removeEventListener('blur', close);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  return (
    <div
      className={className ? 'dropdown ' + className : 'dropdown'}
      onKeyDownCapture={(e) => {
        if (!open) {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setStart(e.key === 'ArrowDown' ? 'first' : 'last');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setStart(undefined);
          button.current?.focus();
        } else {
          navigateList(e, panel.current!);
        }
      }}
    >
      <button
        ref={button}
        type='button'
        className={buttonClassName}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setStart(open ? undefined : 'first')}
      >
        {trigger}
      </button>
      <div ref={panel} id={id} className={'menu ' + align} inert={!open}>
        {children}
      </div>
    </div>
  );
}

type ContextMenuProps = {
  anchor: { x: number; y: number; keyboard: boolean };
  label: string;
  children: ReactNode;
  onClose: (restoreFocus: boolean) => void;
};

// Unlike a button dropdown, the trigger is a point in the document.
export function ContextMenu({
  anchor,
  label,
  children,
  onClose,
}: ContextMenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = panel.current!;
    // The top layer keeps viewport coordinates independent of editor containers.
    if (typeof menu.showPopover === 'function') menu.showPopover();
    // The keyboard selection can lie outside the visible part of a long draft.
    const x = Math.max(8, Math.min(anchor.x, window.innerWidth - 8));
    const y = Math.max(8, Math.min(anchor.y, window.innerHeight - 8));
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = x + width > window.innerWidth - 8 ? x - width : x;
    const top = y + height > window.innerHeight - 8 ? y - height : y;
    menu.style.left = Math.max(8, left) + 'px';
    menu.style.top = Math.max(8, top) + 'px';
    menu.style.transformOrigin =
      x - menu.offsetLeft + 'px ' + (y - menu.offsetTop) + 'px';
    const first = menu.querySelector<HTMLButtonElement>('button:enabled');
    (anchor.keyboard && first ? first : menu).focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    function outside(event: Event) {
      if (event.target instanceof Node && panel.current?.contains(event.target))
        return;
      onClose(event.type === 'scroll');
    }
    const controller = new AbortController();
    const { signal } = controller;
    for (const type of ['pointerdown', 'focusin', 'scroll'])
      document.addEventListener(type, outside, { capture: true, signal });
    window.addEventListener('blur', () => onClose(false), { signal });
    window.addEventListener('resize', () => onClose(true), { signal });
    return () => controller.abort();
  }, [onClose]);

  return (
    <div
      ref={panel}
      popover='manual'
      role='menu'
      className='menu context-menu'
      aria-label={label}
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault();
          onClose(true);
          return;
        }
        navigateList(e);
      }}
    >
      {children}
    </div>
  );
}

// The owner stays mounted when the sidebar closes. Panels already open on
// mount are part of the initial layout, including when a document is restored.
export function useSidebarEntrance(visible: boolean) {
  const [wasHidden, setWasHidden] = useState(!visible);
  if (!visible && !wasHidden) setWasHidden(true);
  return wasHidden;
}

type SidebarProps = {
  side: 'left' | 'right';
  enter?: boolean;
  label: string;
  className: string;
  children: ReactNode;
};

export function Sidebar({
  side,
  enter,
  label,
  className,
  children,
}: SidebarProps) {
  return (
    <aside
      className={className}
      aria-label={label}
      data-sidebar={side}
      data-enter={enter ? '' : undefined}
    >
      {children}
    </aside>
  );
}

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { editor } from './messages.en-US.ts';

export function focusInput(input: HTMLInputElement | null) {
  input?.focus();
}

export function Loading({ children }: { children: ReactNode }) {
  return <span className='loading-shimmer'>{children}</span>;
}

type ModalProps = {
  title: string;
  titleIcon?: ReactNode;
  // An optional decorative panel. The content stands alone at narrow widths.
  illustration?: string;
  // Whose account or which file the dialog is about, under the title.
  subtitle?: ReactNode;
  // Leave it out when the dialog only offers actions. The first row in the
  // content is then the type="submit" button that Enter runs.
  command?: ReactNode;
  children?: ReactNode;
  className?: string;
  size?: 'small' | 'medium' | 'large';
  error?: string;
  // The error is about the dialog's field. Marks it, links the message to it
  // and returns focus to it.
  invalid?: boolean;
  // The result of a command that keeps the dialog open. Pass '' until there is
  // one, so screen readers announce the change.
  status?: string;
  // Null leaves the command as the only way to acknowledge the message. With no
  // command either, a close icon in the corner replaces the action row.
  dismiss?: string | null;
  destructive?: boolean;
  // Ends what the dialog is about, such as a connection. It sits across from
  // the other buttons, never beside the command.
  danger?: { label: string; name: string; onClick: () => void };
  disabled?: boolean;
  // Every label the command can change to while the dialog is open. The button
  // fits the longest, so Cancel stays in place.
  labels?: readonly ReactNode[];
  // Open once the content is ready, instead of resizing when it arrives.
  loading?: boolean;
  // Unsaved input needs confirmation before it is thrown away.
  dirty?: boolean;
  // An operation in progress must report its result before the dialog closes.
  busy?: boolean;
  prepare?: () => void;
  onClose: () => void;
  onSubmit?: () => void;
};

const submitButton = 'button[type="submit"]:enabled';
const dismissButton = 'button[data-dismiss]:enabled';
// A ChoiceList can precede the text field that needs correction.
const dialogField =
  ':is(input:not([type="hidden"], [type="radio"]), textarea, select):enabled';

// A centered dialog grows both ways. Fix its top on open, so any later change
// only extends it downward.
function place(dialog: HTMLDialogElement) {
  dialog.style.removeProperty('--dialog-top');
  const top = Math.max(16, (window.innerHeight - dialog.offsetHeight) / 2);
  dialog.style.setProperty('--dialog-top', top + 'px');
}

// Fits the longest option, so changing the label never moves its neighbors.
export function Label({
  options,
  children,
}: {
  options: readonly ReactNode[];
  children: ReactNode;
}) {
  return (
    <span className='stable-label'>
      <span>{children}</span>
      {options.map((option, index) => (
        <span key={index} aria-hidden='true'>
          {option}
        </span>
      ))}
    </span>
  );
}

// Every dialog shares this frame. Callers supply content and behavior, never
// their own heading, error or action row.
export function Modal({
  title,
  titleIcon,
  illustration,
  subtitle,
  command,
  children,
  className,
  size = 'small',
  error,
  invalid,
  status,
  dismiss = editor.cancel,
  destructive,
  danger,
  disabled,
  labels,
  loading,
  dirty,
  busy,
  prepare,
  onClose,
  onSubmit,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  const id = useId();
  useLayoutEffect(() => {
    if (loading) return;
    const dialog = ref.current!;
    // Let showModal focus the command directly. An action that is hard to undo
    // starts on Cancel, so a stray Enter can never confirm it.
    // With no editable field or enabled command, the browser could otherwise
    // pick a secondary action such as Disconnect as the Enter target.
    const target =
      dialog.querySelector<HTMLInputElement | HTMLButtonElement>(
        dialog.hasAttribute('data-destructive')
          ? dismissButton
          : 'input:not([type="hidden"]):enabled, textarea:enabled, ' +
              submitButton
      ) ?? dialog.querySelector<HTMLButtonElement>(dismissButton);
    // Arrow keys move from the current choice, so start there. Touch does too,
    // since a search field would open the keyboard over the list.
    const choice = dialog.querySelector<HTMLInputElement>(
      '[type="radio"]:checked:enabled'
    );
    const initial =
      choice &&
      (target?.type === 'radio' || matchMedia('(pointer: coarse)').matches)
        ? choice
        : target;
    if (initial) initial.autofocus = true;
    dialog.showModal();
    place(dialog);
    // select() can steal focus back from a checked radio on desktop.
    if (initial instanceof HTMLInputElement && initial.type !== 'radio')
      initial.select();
    // Restore focus to the opener even when React unmounts us after submit.
    return () => dialog.close();
  }, [loading]);
  useLayoutEffect(() => {
    if (!asking) return;
    const dialog = ref.current!;
    dialog.querySelector<HTMLButtonElement>(dismissButton)?.focus();
    return () => dialog.querySelector<HTMLElement>(dialogField)?.focus();
  }, [asking]);
  const locked = disabled || busy;
  const corner = dismiss === null && command === undefined;
  useLayoutEffect(() => {
    // Disabling a focused command drops its focus. Return it for the next try.
    const dialog = ref.current!;
    if (!locked && dialog.open && !dialog.contains(document.activeElement))
      dialog.querySelector<HTMLButtonElement>(submitButton)?.focus();
  }, [locked]);
  useLayoutEffect(() => {
    if (!error || !invalid) return;
    const field = ref.current!.querySelector<HTMLElement>(dialogField);
    if (!field) return;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', id + '-error');
    field.focus();
    return () => {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    };
  }, [error, id, invalid]);
  useEffect(() => {
    function release() {
      const dialog = ref.current!;
      if (!dialog.open) return;
      dialog
        .querySelector<HTMLElement>('.dialog-body')
        ?.style.removeProperty('max-height');
      dialog
        .querySelector<HTMLElement>(submitButton)
        ?.style.removeProperty('min-width');
      dialog.removeAttribute('data-held');
      place(dialog);
    }
    window.addEventListener('resize', release);
    return () => window.removeEventListener('resize', release);
  }, []);

  // Keep everything in place while a command reports its result. A message
  // extends the dialog, new rows scroll inside the body, and a shorter label
  // doesn't move Cancel.
  function hold() {
    const dialog = ref.current!;
    const body = dialog.querySelector<HTMLElement>('.dialog-body');
    const limit = parseFloat(getComputedStyle(dialog).maxHeight);
    const full = dialog.getBoundingClientRect().height > limit - 1;
    if (body && (full || status !== undefined))
      body.style.maxHeight = body.getBoundingClientRect().height + 'px';
    const button = dialog.querySelector<HTMLElement>(submitButton);
    if (button)
      button.style.minWidth = button.getBoundingClientRect().width + 'px';
    dialog.toggleAttribute('data-held', true);
  }

  function close() {
    if (busy) return;
    if (dirty) {
      hold();
      setAsking(true);
    } else onClose();
  }

  return (
    <dialog
      ref={ref}
      role={destructive ? 'alertdialog' : undefined}
      aria-labelledby={id + '-title'}
      aria-describedby={destructive ? id + '-body' : undefined}
      data-size={size}
      data-illustrated={illustration ? '' : undefined}
      data-destructive={destructive ? '' : undefined}
      // Browsers can ignore a cancelled Escape when it is pressed repeatedly.
      closedby={busy || dirty ? 'none' : 'any'}
      onCancel={(e) => {
        // A file input inside the dialog also fires a bubbling cancel event.
        if (e.target !== e.currentTarget) return;
        // Clear the mode on Escape before the deferred native close event.
        e.preventDefault();
        close();
      }}
      onClose={(e) => {
        const dialog = e.currentTarget;
        if (e.target !== dialog || dialog.open) return;
        // Browsers without closedby can still force a guarded dialog shut.
        if (busy || dirty) dialog.showModal();
        close();
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' && (busy || dirty)) {
          e.preventDefault();
          if (asking) setAsking(false);
          else close();
          return;
        }
        if (e.key !== 'Enter') return;
        // Holding Enter on the opener must never confirm the next command.
        if (e.repeat) e.preventDefault();
        // Clicking non-interactive content leaves focus on the dialog itself.
        else if (e.target === e.currentTarget && !destructive) {
          e.preventDefault();
          e.currentTarget
            .querySelector<HTMLButtonElement>(submitButton)
            ?.click();
        }
      }}
    >
      {illustration && (
        <img className='dialog-illustration' src={illustration} alt='' />
      )}
      <form
        className='dialog-frame'
        onSubmit={(e) => {
          e.preventDefault();
          if (asking || busy) return;
          hold();
          onSubmit?.();
        }}
      >
        <div className='dialog-heading'>
          {titleIcon}
          <div>
            <h2 id={id + '-title'}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {corner && (
            <button
              type='button'
              className='dialog-close'
              data-dismiss=''
              aria-label={editor.close}
              disabled={busy}
              onClick={close}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {children && (
          <div
            id={id + '-body'}
            className={className ? 'dialog-body ' + className : 'dialog-body'}
          >
            {children}
          </div>
        )}
        {/* Next to the content it explains. Only the buttons move down for it. */}
        {error && (
          <p id={id + '-error'} className='dialog-error' role='alert'>
            {error}
          </p>
        )}
        {asking ? (
          <div className='dialog-actions'>
            <p id={id + '-discard'}>{editor.discardChanges}</p>
            <button
              type='button'
              data-dismiss=''
              aria-describedby={id + '-discard'}
              onClick={() => setAsking(false)}
            >
              {editor.keepEditing}
            </button>
            <button type='button' className='destroy' onClick={onClose}>
              {editor.discard}
            </button>
          </div>
        ) : corner && !danger && status === undefined ? null : (
          <div className='dialog-actions'>
            {danger && (
              <button
                type='button'
                className='danger'
                aria-label={danger.name}
                disabled={busy}
                onClick={danger.onClick}
              >
                {danger.label}
              </button>
            )}
            {status !== undefined && <output>{status}</output>}
            {dismiss !== null && (
              <button
                type='button'
                data-dismiss=''
                disabled={busy}
                onClick={close}
              >
                {dismiss}
              </button>
            )}
            {command !== undefined && (
              <button
                type='submit'
                className={destructive ? 'destroy' : 'dark-button'}
                disabled={disabled || busy}
                onPointerEnter={prepare}
                onFocus={prepare}
              >
                {labels ? <Label options={labels}>{command}</Label> : command}
              </button>
            )}
          </div>
        )}
      </form>
    </dialog>
  );
}

type Choice = {
  value: string;
  label: string;
  icon?: ReactNode;
  note?: string;
  level?: number;
  // Where the choice sits. Search results show it in place of the indent.
  context?: string;
};

const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// Every word must match, and at least one must be in the choice's own name.
// Names that start with the query come first.
export function searchChoices<T extends Choice>(
  options: readonly T[],
  query: string
): readonly T[] {
  const text = fold(query).trim();
  if (!text) return options;
  const words = text.split(/\s+/);
  const starts = (option: T) => fold(option.label).startsWith(text);
  return options
    .filter(({ label, context = '' }) => {
      const name = fold(label);
      const place = fold(context);
      return (
        words.some((word) => name.includes(word)) &&
        words.every((word) => name.includes(word) || place.includes(word))
      );
    })
    .toSorted((a, b) => Number(starts(b)) - Number(starts(a)));
}

const searchLimit = 10;

// Choices listed in full, for a dialog. A picker there would open a second
// pop-up over the first. A long list gets a search field and scrolls below it.
export function ChoiceList({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
}) {
  const name = useId();
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLFieldSetElement>(null);
  const [initial] = useState(value);
  const [query, setQuery] = useState('');
  const searchable = options.length > searchLimit;
  const results = searchChoices(options, query);
  const searching = !!query.trim();
  const chosen = results.find((option) => option.value === value);

  // Runs after the dialog opens, when the rows have a layout.
  useEffect(() => {
    list.current
      ?.querySelector('label:has(:checked)')
      ?.scrollIntoView({ block: 'center' });
  }, [query]);

  // Typing in the list moves the text to the search field.
  function continueSearch(e: KeyboardEvent) {
    if (
      e.key.length === 1 &&
      e.key !== ' ' &&
      !(e.metaKey || e.ctrlKey || e.altKey)
    )
      search.current?.focus();
  }

  // Select the best match, so Enter never acts on a row the search has hidden.
  function find(text: string) {
    setQuery(text);
    const match =
      text.trim() &&
      searchChoices(options, text).find((option) => option.value !== initial);
    onChange(match ? match.value : initial);
  }

  return (
    <>
      {searchable && (
        <input
          ref={search}
          role='searchbox'
          aria-label={editor.search}
          placeholder={editor.search}
          autoComplete='off'
          value={query}
          onChange={(e) => find(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' || e.nativeEvent.isComposing) return;
            const row =
              list.current?.querySelector<HTMLInputElement>(':checked') ??
              list.current?.querySelector('input');
            if (!row) return;
            e.preventDefault();
            row.focus();
          }}
        />
      )}
      <fieldset
        ref={list}
        className='choices'
        aria-label={label}
        data-searchable={searchable || undefined}
        style={{ '--rows': options.length } as CSSProperties}
      >
        {searchable && (
          <output data-empty={!results.length || undefined}>
            {!results.length
              ? editor.noMatches
              : searching &&
                chosen &&
                [chosen.label, chosen.context].filter(Boolean).join(', ')}
          </output>
        )}
        {results.map((option) => (
          <label
            key={option.value}
            style={
              {
                '--level': searching ? 0 : (option.level ?? 0),
              } as CSSProperties
            }
          >
            <input
              type='radio'
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              onKeyDown={continueSearch}
            />
            {option.icon}
            <span>
              {option.label}
              {searching && option.context && (
                <small title={option.context}>{option.context}</small>
              )}
            </span>
            {option.note && <small>{option.note}</small>}
            <Check size={14} aria-hidden='true' />
          </label>
        ))}
      </fieldset>
    </>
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

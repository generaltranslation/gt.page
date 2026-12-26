import { Link } from '@tanstack/react-router';
import {
  Check,
  ChevronDown,
  ChevronsUpDown,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Pencil,
  X,
} from 'lucide-react';
import { CodeBracketIcon, DocumentTextIcon } from '@heroicons/react/16/solid';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { products, productIds, repository, type Product } from './navigation';
import type { Guide } from './guides';

export function Modal({
  label,
  children,
  close,
  drawer = false,
}: {
  label: string;
  children: ReactNode;
  close: () => void;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={drawer ? 'drawer' : 'search-dialog'}
      onCancel={close}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className='dialog-content'>
        {children}
        <button
          type='button'
          className='icon close'
          aria-label='Close'
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
    </dialog>
  );
}

function Dropdown({
  label,
  type,
  trigger,
  children,
}: {
  label: string;
  type: 'switcher' | 'actions';
  trigger: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return;
    if (initialFocus.current !== null) {
      focusItem(initialFocus.current);
      initialFocus.current = null;
    }
    function dismiss(e: PointerEvent) {
      if (!button.current?.parentElement?.contains(e.target as Node))
        setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  function focusItem(index: number) {
    const options = panel.current?.querySelectorAll<HTMLElement>('a,button');
    if (options?.length)
      options[(index + options.length) % options.length]?.focus();
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      button.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const reverse = event.key === 'ArrowUp' || event.key === 'End';
    if (!open) {
      initialFocus.current = reverse ? -1 : 0;
      setOpen(true);
      return;
    }
    const options = Array.from(panel.current!.querySelectorAll('a,button'));
    const current = options.indexOf(event.target as HTMLElement);
    if (current < 0 || event.key === 'Home' || event.key === 'End')
      focusItem(reverse ? -1 : 0);
    else focusItem(current + (reverse ? -1 : 1));
  }
  return (
    <div
      className={'dropdown ' + type}
      onKeyDownCapture={onKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type='button'
        className='trigger'
        ref={button}
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      <div
        className='panel'
        ref={panel}
        id={id}
        inert={!open}
        onClickCapture={(event) => {
          if ((event.target as Element).closest('a, button')) {
            setOpen(false);
            button.current?.focus();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

function ProductIcon({ product }: { product: Product }) {
  const Icon = product === 'page' ? DocumentTextIcon : CodeBracketIcon;
  return <Icon width={17} height={17} aria-hidden='true' />;
}
export function ProductSwitcher({ product }: { product: Product }) {
  const active = products[product];
  return (
    <Dropdown
      type='switcher'
      label={'Switch documentation, ' + active.name}
      trigger={
        <>
          <ProductIcon product={product} />
          {active.name}
          <ChevronsUpDown size={14} />
        </>
      }
    >
      {productIds.map((key) => (
        <Link
          key={key}
          to='/$'
          params={{ _splat: key }}
          aria-current={product === key ? 'true' : undefined}
        >
          <span className='product-icon'>
            <ProductIcon product={key} />
          </span>
          <span>
            <strong>{products[key].name}</strong>
            <small>{products[key].description}</small>
          </span>
          {product === key && <Check size={15} />}
        </Link>
      ))}
    </Dropdown>
  );
}

export function ThemeToggle() {
  return (
    <button
      type='button'
      className='theme icon'
      aria-label='Toggle theme'
      onClick={() => {
        const theme =
          document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = theme;
        try {
          localStorage.setItem('gt-docs-theme', theme);
        } catch {
          /* The current tab can still change theme. */
        }
      }}
    >
      <span title='Dark mode' aria-hidden='true' className='light-icon'>
        ◐
      </span>
      <span title='Light mode' aria-hidden='true' className='dark-icon'>
        ◑
      </span>
    </button>
  );
}

function useCopy() {
  const [message, setMessage] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copied');
    } catch {
      setMessage('Copy failed');
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(''), 1800);
  }
  return { message, copy };
}
export function CopyButton({
  value,
  label,
  compact = false,
}: {
  value: string;
  label: string;
  compact?: boolean;
}) {
  const { message, copy } = useCopy();
  return (
    <button
      type='button'
      onClick={() => void copy(value)}
      className='copy'
      title={message || label}
      aria-label={message || label}
    >
      {message === 'Copied' ? <Check size={14} /> : <Copy size={14} />}
      <span className={compact ? 'sr-only' : ''} aria-live='polite'>
        {message || label}
      </span>
    </button>
  );
}

export function PageActions({ guide }: { guide: Guide }) {
  const { message, copy } = useCopy();
  return (
    <div className='split'>
      <CopyButton label={message || 'Copy page'} value={guide.markdown} />
      <Dropdown
        type='actions'
        label='More page actions'
        trigger={<ChevronDown size={14} />}
      >
        <button
          type='button'
          onClick={() => {
            void copy(window.location.href);
          }}
        >
          <Link2 size={16} />
          Copy page link
        </button>
        <a
          download={guide.path.replace('/', '-') + '.md'}
          href={
            'data:text/markdown;charset=utf-8,' +
            encodeURIComponent(guide.markdown)
          }
        >
          <Download size={16} />
          Download Markdown
        </a>
        <a
          href={repository + '/edit/main/apps/docs/content/' + guide.file}
          target='_blank'
          rel='noreferrer'
        >
          <Pencil size={16} />
          Edit on GitHub
          <ExternalLink size={13} />
        </a>
      </Dropdown>
    </div>
  );
}

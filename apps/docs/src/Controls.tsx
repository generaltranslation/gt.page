import { Link, useRouter } from '@tanstack/react-router';
import {
  Check,
  ChevronDown,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import {
  ListBulletIcon,
  BookOpenIcon,
  DocumentTextIcon as MarkdownIcon,
} from '@heroicons/react/24/solid';
import { SiClaude } from '@icons-pack/react-simple-icons';
import { ChatGPTMark } from '../../page/src/workspace/BrandMarks';
import { SwitcherRipple } from './SwitcherRipple';
import { CodeBracketIcon, DocumentTextIcon } from '@heroicons/react/16/solid';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { products, productIds, type Product } from './navigation';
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
      event.stopPropagation();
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
        aria-haspopup={type === 'actions' ? 'menu' : undefined}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      <div
        className='panel'
        role={type === 'actions' ? 'menu' : undefined}
        aria-label={type === 'actions' ? label : undefined}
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

function ProductLabel({ product }: { product: Product }) {
  const Icon = product === 'page' ? DocumentTextIcon : CodeBracketIcon;
  return (
    <>
      <span className='product-icon'>
        <Icon width={18} height={18} aria-hidden='true' />
      </span>
      <span className='product-label'>
        <strong>{products[product].name}</strong>
        <small>{products[product].description}</small>
      </span>
    </>
  );
}

export function ProductSwitcher({
  product,
  onNavigate,
}: {
  product: Product;
  onNavigate?: () => void;
}) {
  return (
    <Dropdown
      type='switcher'
      label={'Switch documentation, ' + products[product].name}
      trigger={
        <>
          <ProductLabel product={product} />
          <span className='ripple'>
            <SwitcherRipple />
            <ChevronsUpDown size={16} />
          </span>
        </>
      }
    >
      {productIds.map((key) => (
        <Link
          key={key}
          to='/$'
          params={{ _splat: key }}
          onClick={onNavigate}
          aria-current={product === key ? 'true' : undefined}
        >
          <ProductLabel product={key} />
          {product === key && <Check size={14} />}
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

function useCopy(value: string) {
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'copied' | 'failed'
  >('idle');
  const timer = useRef<number | undefined>(undefined);
  const busy = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    if (busy.current) return;
    busy.current = true;
    window.clearTimeout(timer.current);
    setStatus('pending');
    try {
      // The build already includes the same Markdown served at <path>.md.
      // Write directly in the click gesture, including in Safari.
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('failed');
    } finally {
      busy.current = false;
      timer.current = window.setTimeout(() => setStatus('idle'), 2000);
    }
  }

  const message =
    status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : '';
  const icon =
    status === 'copied' ? (
      <Check className='copied' size={14} />
    ) : status === 'pending' ? (
      <Loader2 className='copying' size={14} />
    ) : (
      <Copy size={14} />
    );
  return { message, icon, copy, pending: status === 'pending' };
}

export function CopyButton({ value }: { value: string }) {
  const { message, icon, copy, pending } = useCopy(value);
  const label = message || 'Copy code';
  return (
    <button
      type='button'
      onClick={copy}
      className='copy'
      title={label}
      aria-label={label}
      aria-busy={pending}
    >
      {icon}
      <span className='sr-only' aria-live='polite'>
        {label}
      </span>
    </button>
  );
}

function Action({
  icon,
  title,
  description,
  href,
  onSelect,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  href?: string;
  onSelect?: () => void;
}) {
  const body = (
    <>
      <span className='action-icon' aria-hidden='true'>
        {icon}
      </span>
      <span className='action-label'>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      {href && <ExternalLink size={16} />}
    </>
  );
  return href ? (
    <a role='menuitem' href={href} target='_blank' rel='noopener noreferrer'>
      {body}
    </a>
  ) : (
    <button type='button' role='menuitem' onClick={onSelect}>
      {body}
    </button>
  );
}

export function PageActions({ guide }: { guide: Guide }) {
  const { message, icon, copy, pending } = useCopy(guide.markdown);
  const path = '/' + guide.path + '.md';
  const label = message || 'Copy page';
  const origin = useRouter().origin;
  const prompt = encodeURIComponent(
    'Read this documentation page and answer my questions about it: ' +
      origin +
      path
  );
  return (
    <div className='split'>
      <button
        type='button'
        className='copy'
        onClick={copy}
        aria-label={label}
        aria-busy={pending}
      >
        {icon}
        <span aria-live='polite'>{label}</span>
      </button>
      <Dropdown
        type='actions'
        label='More ways to use this page'
        trigger={<ChevronDown size={14} />}
      >
        <Action
          icon={<Copy />}
          title='Copy page'
          description='Copy this page as markdown for agents'
          onSelect={copy}
        />
        <Action
          icon={<MarkdownIcon />}
          title='View as Markdown'
          description='View this page as plain text'
          href={path}
        />
        <Action
          icon={<ListBulletIcon />}
          title='LLMs.txt'
          description='The documentation index for agents'
          href='/llms.txt'
        />
        <Action
          icon={<BookOpenIcon />}
          title='LLMs full'
          description='See the entire documentation site as markdown for agents'
          href='/llms-full.txt'
        />
        <Action
          icon={<SiClaude />}
          title='Open in Claude'
          description='Ask Claude about this page'
          href={'https://claude.ai/new?q=' + prompt}
        />
        <Action
          icon={<ChatGPTMark />}
          title='Open in ChatGPT'
          description='Ask ChatGPT about this page'
          href={'https://chatgpt.com/?q=' + prompt}
        />
      </Dropdown>
    </div>
  );
}

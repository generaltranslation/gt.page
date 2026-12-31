import { useLayoutEffect, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  EllipsisVertical,
  File,
  Folder,
  FolderOpen,
  Play,
} from 'lucide-react';
import { editorErrors } from './errors.ts';
import type { EditorView } from 'prosemirror-view';
import { canOpenLink, type OpenFile } from './links.ts';
import { OpenLink } from './OpenLink.tsx';
import { formatMessage } from './locale.ts';
import { docsBlock } from './mdxDocs.ts';
import { mdx } from './messages.en-US.ts';
import './mdxDocs.css';

export { docsBlock, editItem } from './mdxDocs.ts';

type Block = NonNullable<ReturnType<typeof docsBlock>>;

export function ActionIcon({ block }: { block: Block }) {
  if (block.gutter) return <EllipsisVertical size={16} />;
  if (block.kind === 'File')
    return (
      <>
        <File size={15} aria-hidden='true' />
        <span>{block.label}</span>
      </>
    );
  return <Ellipsis size={16} />;
}

function Video({ src }: { src: string }) {
  const [status, setStatus] = useState<'idle' | 'playing' | 'error'>('idle');
  const label = formatMessage(mdx.playVideo, { host: new URL(src).host });
  if (status === 'error')
    return (
      <a href={src} target='_blank' rel='noopener noreferrer'>
        {editorErrors.video}
      </a>
    );
  if (status === 'playing')
    return (
      // oxlint-disable-next-line jsx-a11y/media-has-caption -- The source component supplies only the video URL.
      <video
        src={src}
        controls
        playsInline
        autoPlay
        aria-label={label}
        onError={() => setStatus('error')}
      />
    );
  return (
    <button
      type='button'
      className='jsx-play'
      disabled={!canOpenLink(src)}
      onClick={() => setStatus('playing')}
    >
      <Play size={20} />
      {label}
    </button>
  );
}

function Header({
  view,
  onOpenLink,
  block,
  open,
  toggle,
  description,
}: {
  view: EditorView;
  onOpenLink?: OpenFile;
  block: Block;
  open: boolean;
  toggle: () => void;
  description: ReactNode;
}) {
  const { kind, label } = block;
  switch (kind) {
    case 'Callout':
      return label ? <strong>{label}</strong> : null;
    case 'Folder':
    case 'Accordion': {
      const Mark = open ? FolderOpen : Folder;
      const Chevron = open ? ChevronDown : ChevronRight;
      return (
        <button
          type='button'
          className='jsx-disclosure'
          aria-expanded={open}
          onClick={toggle}
        >
          <Chevron size={14} aria-hidden='true' />
          {kind === 'Folder' && <Mark size={16} aria-hidden='true' />}
          <span>{label}</span>
        </button>
      );
    }
    case 'Card': {
      const { href } = block;
      return (
        <div className='jsx-tile'>
          {href ? (
            <OpenLink
              href={href}
              view={view}
              onOpenLink={onOpenLink}
              fallback={<strong>{label}</strong>}
            >
              {label} <ArrowUpRight size={14} aria-hidden='true' />
            </OpenLink>
          ) : (
            <strong>{label}</strong>
          )}
          {description}
        </div>
      );
    }
    case 'Video':
      return <Video key={block.src} src={block.src} />;
    default:
      return null;
  }
}

type Props = {
  view: EditorView;
  onOpenLink?: OpenFile;
  block: Block;
  dom: HTMLElement;
  editing?: 'label' | 'description';
  editDescription: () => void;
  finishEdit: (value?: string) => void;
  children: ReactNode;
};

export function DocControls({
  view,
  onOpenLink,
  block,
  dom,
  editing,
  editDescription,
  finishEdit,
  children,
}: Props) {
  const { kind, tone, defaultOpen } = block;
  const disclosure = kind === 'Folder' || kind === 'Accordion';
  const [open, setOpen] = useState(
    () =>
      defaultOpen || dom.contains(document.getSelection()?.anchorNode ?? null)
  );

  useLayoutEffect(() => {
    dom.setAttribute('data-docs', kind);
    if (tone) dom.setAttribute('data-tone', tone);
    return () => {
      dom.removeAttribute('data-docs');
      dom.removeAttribute('data-tone');
    };
  }, [dom, kind, tone]);

  // ProseMirror owns the entire body. Fold it without removing any editable
  // nodes, and unfold synchronously for jumps to a selection inside it.
  useLayoutEffect(() => {
    if (!disclosure || open) return;
    dom.setAttribute('data-jsx-collapsed', '');
    function reveal(event: Event) {
      if (event.target === dom) {
        dom.removeAttribute('data-jsx-collapsed');
        setOpen(true);
      }
    }
    dom.addEventListener('jsx-reveal', reveal);
    return () => {
      dom.removeAttribute('data-jsx-collapsed');
      dom.removeEventListener('jsx-reveal', reveal);
    };
  }, [dom, disclosure, open]);

  const Field = editing === 'description' ? 'textarea' : 'input';
  const field = editing && (
    <Field
      aria-label={editing === 'description' ? mdx.description : mdx.itemName}
      defaultValue={block[editing]}
      ref={(input: HTMLInputElement | HTMLTextAreaElement | null) =>
        input?.select()
      }
      onBlur={() => finishEdit()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          finishEdit(e.key === 'Enter' ? e.currentTarget.value.trim() : '');
        }
      }}
    />
  );
  return (
    <>
      {editing === 'label' ? (
        field
      ) : (
        <Header
          view={view}
          onOpenLink={onOpenLink}
          block={block}
          open={open}
          toggle={() => setOpen(!open)}
          description={
            field ||
            (block.description && (
              <button type='button' onClick={editDescription}>
                {block.description}
              </button>
            ))
          }
        />
      )}
      {children}
    </>
  );
}

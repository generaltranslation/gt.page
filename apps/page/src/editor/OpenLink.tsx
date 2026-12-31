import type { ReactNode } from 'react';
import type { EditorView } from 'prosemirror-view';
import { linkAction, type OpenFile } from './links.ts';
import { safeUrl } from './schema.ts';

// Websites open in a new tab from a real link. A heading or a file beside this
// document opens in the editor, where the browser can't resolve its address.
export function OpenLink({
  href,
  view,
  onOpenLink,
  onOpened,
  label,
  fallback,
  children,
}: {
  href: string;
  view: EditorView;
  onOpenLink?: OpenFile;
  onOpened?: () => void;
  label?: string;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const open = linkAction(href, view, onOpenLink);
  if (!open) return fallback;
  if (safeUrl(href))
    return (
      <a
        href={href}
        title={href}
        target='_blank'
        rel='noopener noreferrer'
        aria-label={label}
        draggable={false}
      >
        {children}
      </a>
    );
  return (
    <button
      type='button'
      className='open-link'
      title={href}
      aria-label={label}
      onClick={() => {
        onOpened?.();
        open();
      }}
    >
      {children}
    </button>
  );
}

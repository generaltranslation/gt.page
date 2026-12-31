import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';

// A link to another site gets its own line in a dialog.
export function ExternalLink({
  href,
  children,
  onClick,
}: {
  href: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <a
      className='external-link'
      href={href}
      onClick={onClick}
      target='_blank'
      rel='noreferrer'
    >
      {children}
      <ArrowUpRight size={14} aria-hidden='true' />
    </a>
  );
}

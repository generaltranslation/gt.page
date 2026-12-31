import { isDesktop } from '../library/platform';
import { legal } from './messages.en-US';

const pages = ['terms', 'privacy'] as const;
export type LegalPageName = (typeof pages)[number];

// The desktop app has no web router.
export function legalUrl(page: LegalPageName) {
  return (isDesktop ? 'https://gt.page' : '') + '/legal/' + page;
}

// Keep the editor and any unsaved changes open.
export function LegalLinks({ fromEditor }: { fromEditor?: boolean }) {
  return (
    <nav className='legal-links' aria-label={legal.label}>
      {pages.map((page) => (
        <a
          key={page}
          href={legalUrl(page)}
          target={fromEditor ? '_blank' : undefined}
          rel={fromEditor ? 'noopener noreferrer' : undefined}
          aria-label={legal[page].title}
        >
          {legal[page].short}
        </a>
      ))}
    </nav>
  );
}

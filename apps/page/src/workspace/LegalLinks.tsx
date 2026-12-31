import { isDesktop } from '../library/platform';
import { legal } from './messages.en-US';

const pages = ['terms', 'privacy'] as const;
export type LegalPageName = (typeof pages)[number];

// Keep the editor and any unsaved changes open. The desktop app has no web router.
export function LegalLinks({
  current,
  fromEditor,
}: {
  current?: LegalPageName;
  fromEditor?: boolean;
}) {
  return (
    <nav className='legal-links' aria-label={legal.label}>
      {pages.map((page) => (
        <a
          key={page}
          href={(isDesktop ? 'https://gt.page' : '') + '/legal/' + page}
          target={fromEditor ? '_blank' : undefined}
          rel={fromEditor ? 'noopener noreferrer' : undefined}
          aria-current={current === page ? 'page' : undefined}
          aria-label={legal[page].title}
        >
          {current ? legal[page].title : legal[page].short}
        </a>
      ))}
    </nav>
  );
}

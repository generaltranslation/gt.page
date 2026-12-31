import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatMessage, locale } from '../editor/locale';
import type { LegalPageName } from '../workspace/LegalLinks';
import { legal } from '../workspace/messages.en-US';
import { LegalFooter } from './LegalFooter';
import { LegalHeader } from './LegalHeader';
import { pageLabels } from './messages.en-US';
import { policies } from './policies';

const dates = new Intl.DateTimeFormat(locale, {
  dateStyle: 'long',
  timeZone: 'UTC',
});

export function LegalIndex() {
  const entries = Object.values(policies);
  return (
    <div className='legal-root'>
      <LegalHeader />
      <main className='tc-rail'>
        <section className='legal-index-hero'>
          <div>
            <h1>{legal.resources}</h1>
            <p>{pageLabels.description}</p>
          </div>
          <span>
            {formatMessage(pageLabels.count, { count: entries.length })}
          </span>
        </section>
        <section className='legal-index-list'>
          <div className='legal-ledger'>
            {entries.map(({ title, description, href }, index) => (
              <a className='legal-ledger-row' href={href} key={href}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </div>
                <ArrowUpRight aria-hidden='true' />
              </a>
            ))}
          </div>
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}

function Contents({ page }: { page: LegalPageName }) {
  const { sections } = policies[page];
  const [active, setActive] = useState(sections[0]?.id);
  useEffect(() => {
    const headings = sections.map(({ id }) => document.getElementById(id));
    function update() {
      const current = headings.findLast(
        (heading) => heading && heading.getBoundingClientRect().top <= 100
      );
      setActive(current?.id ?? sections[0]?.id);
    }
    update();
    window.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [sections]);

  return (
    <nav className='legal-toc' aria-label={pageLabels.contents}>
      <span className='legal-toc-label'>{pageLabels.contents}</span>
      <div className='legal-toc-scroll'>
        {sections.map(({ id, title }) => (
          <a
            key={id}
            href={'#' + id}
            aria-current={active === id ? 'location' : undefined}
          >
            {title}
          </a>
        ))}
      </div>
    </nav>
  );
}

export function LegalPage({ page }: { page: LegalPageName }) {
  const policy = policies[page];
  return (
    <div className='legal-root'>
      <LegalHeader />
      <main className='tc-rail'>
        <article className='legal-document-shell'>
          <header className='legal-document-aside'>
            <a className='tc-back-link' href='/legal'>
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden='true' />
              {legal.resources}
            </a>
            <h1>{policy.title}</h1>
            <p>{policy.description}</p>
            <p className='legal-updated'>
              <time dateTime={policy.updated}>
                {formatMessage(pageLabels.updated, {
                  date: dates.format(new Date(policy.updated)),
                })}
              </time>
            </p>
            <Contents page={page} />
          </header>
          <div className='legal-document-body'>
            {policy.introduction.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {policy.sections.map((section) => (
              <section key={section.id}>
                <h2 id={section.id}>{section.title}</h2>
                {section.paragraphs.map((paragraph) =>
                  typeof paragraph === 'string' ? (
                    <p key={paragraph}>{paragraph}</p>
                  ) : (
                    <p key={paragraph.label}>
                      <strong>{paragraph.label}</strong> {paragraph.text}
                    </p>
                  )
                )}
                {section.links?.map(({ href, label }) => (
                  <p key={href}>
                    <a href={href}>{label}</a>
                  </p>
                ))}
                {section.id === 'contact' && (
                  <address>
                    General Translation, Inc.
                    <br />
                    44 Montgomery Street, Suite 830
                    <br />
                    San Francisco, CA 94104, United States
                    <br />
                    <a href={'mailto:' + policy.email}>{policy.email}</a>
                  </address>
                )}
              </section>
            ))}
          </div>
        </article>
      </main>
      <LegalFooter />
    </div>
  );
}

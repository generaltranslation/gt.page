import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  ArrowUpRight,
  ChevronDown,
  Menu,
  Search,
} from 'lucide-react';
import {
  ChatBubbleLeftRightIcon,
  BookOpenIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/16/solid';
import { GitHubMark } from '../../page/src/workspace/BrandMarks';
import { libraryGroups, repository } from './navigation';
import { guides, editorUrl, type Guide } from './guides';
import { Modal, ProductSwitcher, ThemeToggle } from './Controls';
import { SearchBox } from './Search';
import { Article } from './Article';
import { HelpCenter } from './HelpCenter';

function Logo({ close }: { close?: () => void }) {
  return (
    <Link
      to='/$'
      params={{ _splat: 'grader' }}
      activeOptions={{ exact: true }}
      onClick={close}
      className='brand'
      aria-label='gt.page Docs'
    >
      <span className='mark' />
      gt.page <span className='slash'>/</span>
      <span>Docs</span>
    </Link>
  );
}

function Sidebar({
  guide,
  openSearch,
  close,
}: {
  guide: Guide;
  openSearch: () => void;
  close?: () => void;
}) {
  return (
    <div className='sidebar'>
      <Logo close={close} />
      <button type='button' className='search' onClick={openSearch}>
        <Search size={15} />
        Search docs<kbd>⌘ K</kbd>
      </button>
      <nav className='tree' aria-label='gt-grader documentation'>
        {libraryGroups.map((group) => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            <div>
              {guides
                .filter(
                  (item) =>
                    item.product === guide.product && item.group === group.title
                )
                .map((item) => (
                  <Link
                    key={item.path}
                    to='/$'
                    params={{ _splat: item.path }}
                    onClick={close}
                    activeOptions={{ exact: true }}
                    aria-current={item === guide ? 'page' : undefined}
                  >
                    {item.label}
                  </Link>
                ))}
            </div>
          </section>
        ))}
      </nav>
      <footer>
        <a href={editorUrl} target='_blank' rel='noreferrer'>
          <ArrowTopRightOnSquareIcon />
          Open gt.page
          <ArrowUpRight />
        </a>
        <a href={repository + '/issues/new'} target='_blank' rel='noreferrer'>
          <ChatBubbleLeftRightIcon />
          Report an issue
          <ArrowUpRight />
        </a>
        <Link to='/$' params={{ _splat: 'page' }} onClick={close}>
          <BookOpenIcon />
          gt.page Help Center
        </Link>
      </footer>
    </div>
  );
}

function Contents({ guide }: { guide: Guide }) {
  const [active, setActive] = useState(guide.sections[0]?.id);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const headings = guide.sections.map((section) =>
      document.getElementById(section.id)!
    );
    function update() {
      const last =
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 2;
      const current =
        last && window.scrollY > 0
          ? headings.at(-1)
          : headings.findLast((h) => h.getBoundingClientRect().top <= 120);
      setActive((current ?? headings[0])?.id);
    }
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [guide]);
  const toc = guide.sections.map((section) => (
    <a
      key={section.id}
      href={'#' + section.id}
      aria-current={active === section.id ? 'location' : undefined}
      onClick={() => {
        if (details.current) details.current.open = false;
      }}
    >
      {section.title}
    </a>
  ));
  const label = (
    <>
      <AlignLeft size={15} /> On this page
    </>
  );
  return (
    <>
      <nav aria-label='On this page' className='toc'>
        <div>{label}</div>
        {toc}
      </nav>
      <details ref={details} className='mobile-toc'>
        <summary>
          {label}
          <ChevronDown size={14} />
        </summary>
        <nav>{toc}</nav>
      </details>
    </>
  );
}

export function Documentation({ guide }: { guide?: Guide }) {
  const [overlay, setOverlay] = useState<'search' | 'drawer' | null>(null);
  const close = () => setOverlay(null);
  const search = () => setOverlay('search');
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!guide) {
          document.querySelector<HTMLInputElement>('.help-home input')?.focus();
          return;
        }
        setOverlay((value) => (value === 'search' ? null : 'search'));
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [guide]);
  return (
    <>
      <a className='skip' href='#content'>
        Skip to content
      </a>
      {guide?.product !== 'grader' ? (
        <HelpCenter key={guide?.path ?? 'page'} guide={guide} search={search} />
      ) : (
        <div className='layout'>
          <aside>
            <Sidebar guide={guide} openSearch={search} />
          </aside>
          <header className='controls'>
            <button
              className='icon mobile'
              type='button'
              onClick={() => setOverlay('drawer')}
              aria-label='Open navigation'
            >
              <Menu size={19} />
            </button>
            <Logo />
            <div className='tools'>
              <button
                className='icon mobile'
                type='button'
                onClick={search}
                aria-label='Search docs'
              >
                <Search size={16} />
              </button>
              <ThemeToggle />
              <a
                className='github'
                href={repository}
                target='_blank'
                rel='noreferrer'
              >
                <GitHubMark />
                GitHub
              </a>
              <ProductSwitcher product={guide.product} />
            </div>
          </header>
          <Contents key={'contents-' + guide.path} guide={guide} />
          <main key={guide.path} id='content' tabIndex={-1}>
            <Article guide={guide} />
          </main>
          {overlay === 'drawer' && (
            <Modal label='Site navigation' close={close} drawer>
              <Sidebar guide={guide} openSearch={search} close={close} />
            </Modal>
          )}
        </div>
      )}
      {overlay === 'search' && guide && (
        <Modal label='Search documentation' close={close}>
          <SearchBox product={guide.product} close={close} />
        </Modal>
      )}
    </>
  );
}

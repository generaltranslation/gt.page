import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { AlignLeft, ChevronDown, Menu, Search } from 'lucide-react';
import {
  ChatBubbleLeftRightIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/16/solid';
import { GitHubMark } from '../../page/src/workspace/BrandMarks';
import { groups, products, repository } from './navigation';
import { guides, editorUrl, type Guide } from './guides';
import { Modal, ProductSwitcher, ThemeToggle } from './Controls';
import { SearchBox } from './Search';
import { Article } from './Article';

function Logo({ close }: { close?: () => void }) {
  return (
    <Link
      to='/$'
      params={{ _splat: 'page' }}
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

function Sidebar({ guide, close }: { guide: Guide; close?: () => void }) {
  return (
    <div className='sidebar'>
      <Logo close={close} />
      <ProductSwitcher product={guide.product} onNavigate={close} />
      <nav
        className='tree'
        aria-label={products[guide.product].name + ' documentation'}
      >
        {groups[guide.product].map((group) => (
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
        </a>
        <a href={repository} target='_blank' rel='noreferrer'>
          <GitHubMark />
          GitHub
        </a>
        <a href={repository + '/issues/new'} target='_blank' rel='noreferrer'>
          <ChatBubbleLeftRightIcon />
          Report an issue
        </a>
      </footer>
    </div>
  );
}

function Contents({ guide }: { guide: Guide }) {
  const [active, setActive] = useState(guide.sections[0]?.id);
  const details = useRef<HTMLDetailsElement>(null);
  const progress = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const headings = guide.sections.map((section) =>
      document.getElementById(section.id)!
    );
    function update() {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      const last = window.scrollY >= height - 2;
      if (progress.current) {
        const ratio =
          height > 0 ? Math.max(0, Math.min(1, window.scrollY / height)) : 1;
        progress.current.style.strokeDashoffset = String(1 - ratio);
      }
      const current =
        last && window.scrollY > 0
          ? headings.at(-1)
          : headings.findLast((h) => h.getBoundingClientRect().top <= 141);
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
          <svg
            width='16'
            height='16'
            viewBox='0 0 16 16'
            fill='none'
            stroke='currentColor'
            strokeWidth='1.35'
            aria-hidden='true'
          >
            <circle cx='8' cy='8' r='7' opacity='.24' />
            <circle
              ref={progress}
              cx='8'
              cy='8'
              r='7'
              pathLength='1'
              strokeDasharray='1'
              strokeDashoffset='1'
              transform='rotate(-90 8 8)'
            />
          </svg>
          On this page
          <ChevronDown size={14} />
        </summary>
        <nav>{toc}</nav>
      </details>
    </>
  );
}

export function Documentation({ guide }: { guide: Guide }) {
  const [overlay, setOverlay] = useState<'search' | 'drawer' | null>(null);
  const close = () => setOverlay(null);
  const search = () => setOverlay('search');
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOverlay((value) => (value === 'search' ? null : 'search'));
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  return (
    <>
      <a className='skip' href='#content'>
        Skip to content
      </a>
      <div className='layout'>
        <aside>
          <Sidebar guide={guide} />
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
          <ProductSwitcher product={guide.product} />
          <div className='tools'>
            <button
              className='icon'
              title='Search docs (⌘ K)'
              aria-keyshortcuts='Meta+k Control+k'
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
            <a
              className='editor-link'
              href={editorUrl}
              target='_blank'
              rel='noreferrer'
            >
              Open gt.page
            </a>
          </div>
        </header>
        <Contents key={'contents-' + guide.path} guide={guide} />
        <main key={guide.path} id='content' tabIndex={-1}>
          <Article guide={guide} />
        </main>
        {overlay === 'drawer' && (
          <Modal label='Site navigation' close={close} drawer>
            <Sidebar guide={guide} close={close} />
          </Modal>
        )}
      </div>
      {overlay === 'search' && (
        <Modal label='Search documentation' close={close}>
          <SearchBox product={guide.product} close={close} />
        </Modal>
      )}
    </>
  );
}

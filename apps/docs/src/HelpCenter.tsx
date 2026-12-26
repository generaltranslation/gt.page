import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowUpRight, ChevronRight, Search } from 'lucide-react';
import {
  ClockIcon,
  DocumentPlusIcon,
  DocumentTextIcon,
  PencilSquareIcon,
  BookOpenIcon,
} from '@heroicons/react/16/solid';
import { editorUrl, guides, type Guide } from './guides';
import { Article } from './Article';
import { ProductSwitcher, ThemeToggle } from './Controls';
import { SearchBox } from './Search';

const topicIcons: Record<string, typeof BookOpenIcon> = {
  start: DocumentPlusIcon,
  writing: PencilSquareIcon,
  documents: ClockIcon,
  'google-docs': DocumentTextIcon,
};

function Topics() {
  return (
    <nav className='topics' aria-label='Help topics'>
      {guides
        .filter((item) => item.product === 'page')
        .map((item) => {
          const Icon = topicIcons[item.slug] ?? BookOpenIcon;
          return (
            <Link key={item.path} to='/$' params={{ _splat: item.path }}>
              <span className={'topic-icon ' + item.slug}>
                <Icon width={20} height={20} />
              </span>
              <span>
                <strong>{item.title}</strong>
                <span>{item.description}</span>
              </span>
              <ChevronRight size={16} />
            </Link>
          );
        })}
    </nav>
  );
}

export function HelpCenter({
  guide,
  search,
}: {
  guide?: Guide;
  search: () => void;
}) {
  return (
    <div className='help'>
      <header className='help-header'>
        <Link
          to='/$'
          params={{ _splat: 'page' }}
          className='brand'
          activeOptions={{ exact: true }}
          aria-label='gt.page Help Center'
        >
          <span className='mark' />
          gt.page <span className='slash'>/</span>
          <span>Help Center</span>
        </Link>
        <div className='tools'>
          {guide && (
            <button
              className='icon'
              type='button'
              onClick={search}
              aria-label='Search help articles'
            >
              <Search size={16} />
            </button>
          )}
          <ThemeToggle />
          <a className='open-editor' href={editorUrl}>
            Open gt.page <ArrowUpRight size={14} />
          </a>
          <ProductSwitcher product='page' />
        </div>
      </header>
      {guide ? (
        <main id='content' className='help-article' tabIndex={-1}>
          <Link to='/$' params={{ _splat: 'page' }} className='back'>
            <ArrowLeft size={15} /> All topics
          </Link>
          <Article guide={guide} />
        </main>
      ) : (
        <main id='content' className='help-home' tabIndex={-1}>
          <h1>How can we help?</h1>
          <SearchBox product='page' inline />
          <Topics />
        </main>
      )}
    </div>
  );
}

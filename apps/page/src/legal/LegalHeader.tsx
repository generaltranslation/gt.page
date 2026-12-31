import { useHydrated } from '@tanstack/react-router';
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Equal,
  FileText,
  List,
  Search,
  Shield,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { ChoiceList, Dropdown, Modal } from '../editor/Surfaces';
import { legal, workspace } from '../workspace/messages.en-US';
import { guides } from './LegalFooter';
import { footer, pageLabels } from './messages.en-US';
import { policies } from './policies';

const choices = Object.values(policies).flatMap(({ href, sections, title }) =>
  sections.map((section) => ({
    value: href + '#' + section.id,
    label: section.title,
    note: title,
  }))
);

export function LegalSearch({ close }: { close: () => void }) {
  const [target, setTarget] = useState('');
  return (
    <Modal
      size='medium'
      title={pageLabels.sections}
      command={pageLabels.open}
      disabled={!target}
      onClose={close}
      onSubmit={() => {
        if (!target) return;
        close();
        window.location.assign(target);
      }}
    >
      <ChoiceList
        label={pageLabels.sections}
        value={target}
        options={choices}
        onChange={setTarget}
      />
    </Modal>
  );
}

export function LegalHeader() {
  const [search, setSearch] = useState(false);
  const hydrated = useHydrated();
  const [dark, setDark] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.dataset.theme === 'dark'
  );
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearch(true);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  function toggleTheme() {
    const next = dark ? 'light' : 'dark';
    setDark(!dark);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('gt-page-theme', next);
    } catch {
      // The theme still applies for this visit if storage is disabled.
    }
  }

  const themeIcon = (
    <span aria-hidden='true'>
      <span className='light-icon'>◐</span>
      <span className='dark-icon'>◑</span>
    </span>
  );
  const themeTitle = hydrated && dark ? workspace.light : workspace.dark;
  const docs = guides + 'index.md';
  return (
    <header className='legal-header'>
      <nav aria-label={footer.product}>
        <a href='/' className='legal-brand' aria-label={footer.home} />
        <div className='legal-nav-links'>
          <a href='/legal'>{footer.resources}</a>
          <a href={docs}>{pageLabels.docs}</a>
          <a href='/legal/terms'>{legal.terms.short}</a>
          <a href='/legal/privacy'>{legal.privacy.short}</a>
        </div>
        <button
          type='button'
          className='legal-search'
          onClick={() => setSearch(true)}
          aria-keyshortcuts='Meta+k Control+k'
        >
          <Search size={16} aria-hidden='true' />
          {pageLabels.search}
          <kbd aria-hidden='true'>⌘</kbd>
          <kbd aria-hidden='true'>K</kbd>
        </button>
        <button
          type='button'
          className='theme-toggle'
          onClick={toggleTheme}
          aria-label={workspace.toggleTheme}
          title={themeTitle}
        >
          {themeIcon}
        </button>
        <a href='/downloads' className='legal-download'>
          {footer.downloads}
        </a>
        <a href='/' className='legal-open'>
          {pageLabels.editor}
          <ChevronRight size={14} aria-hidden='true' />
        </a>
        <Dropdown
          className='legal-mobile'
          align='right'
          label={pageLabels.menu}
          trigger={<Equal size={18} aria-hidden='true' />}
        >
          <button type='button' onClick={() => setSearch(true)}>
            <Search />
            {pageLabels.search}
          </button>
          <button
            type='button'
            className='theme-toggle'
            onClick={toggleTheme}
            aria-label={workspace.toggleTheme}
            title={themeTitle}
          >
            {themeIcon}
            {workspace.toggleTheme}
          </button>
          <hr />
          <button
            type='button'
            onClick={() => window.location.assign('/legal')}
          >
            <List />
            {pageLabels.viewResources}
          </button>
          <button
            type='button'
            onClick={() => window.location.assign('/legal/terms')}
          >
            <FileText />
            {pageLabels.viewTerms}
          </button>
          <button
            type='button'
            onClick={() => window.location.assign('/legal/privacy')}
          >
            <Shield />
            {pageLabels.viewPrivacy}
          </button>
          <button type='button' onClick={() => window.location.assign(docs)}>
            <BookOpen />
            {pageLabels.viewDocs}
            <ArrowUpRight />
          </button>
        </Dropdown>
      </nav>
      {search && <LegalSearch close={() => setSearch(false)} />}
    </header>
  );
}

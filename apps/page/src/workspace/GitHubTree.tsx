import { Loading } from '../editor/Surfaces';
import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  DocumentTextIcon,
  FolderIcon,
  FolderOpenIcon,
} from '@heroicons/react/16/solid';
import { ChevronDown, Search } from 'lucide-react';
import { folderName, parentFolder } from '../library/folders';
import {
  ancestors,
  indexGitHubPaths,
  treeWindow,
  type GitHubRow,
} from '../library/githubPaths';
import { gitTree as t } from './messages.en-US';
import './githubTree.css';

type Props = {
  files: readonly string[];
  active?: string;
  dirty: ReadonlySet<string>;
  open: (path: string) => void;
  loading?: string;
};

export const GitHubTree = memo(function GitHubTree({
  files,
  active,
  dirty,
  open,
  loading,
}: Props) {
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const focusAfterMove = useRef(false);
  const [height, setHeight] = useState(600);
  const [top, setTop] = useState(0);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(active);
  const [previous, setPrevious] = useState(active);
  const [expanded, setExpanded] = useState(() =>
    ancestors(active ? [active] : [])
  );
  const paths = useMemo(() => indexGitHubPaths(files), [files]);
  const changed = useMemo(() => ancestors(dirty), [dirty]);
  const rows = useMemo(() => paths(expanded, query), [paths, expanded, query]);
  const index = useMemo(
    () =>
      Math.max(
        0,
        rows.findIndex((row) => row.path === cursor)
      ),
    [rows, cursor]
  );
  const searching = !!query.trim();
  const [touch] = useState(
    () =>
      typeof matchMedia !== 'undefined' &&
      matchMedia('(pointer: coarse)').matches
  );
  const rowHeight = searching || touch ? 44 : 32;
  if (previous !== active) {
    setPrevious(active);
    if (active) {
      setExpanded(new Set([...expanded, ...ancestors([active])]));
      setCursor(active);
      if (searching && !rows.some((row) => row.path === active)) setQuery('');
    }
  }

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setHeight(entry.contentRect.height);
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (focusAfterMove.current) target.current?.focus({ preventScroll: true });
    focusAfterMove.current = false;
    target.current?.scrollIntoView({ block: 'nearest' });
  }, [index, cursor, query, rowHeight]);

  function filter(value: string) {
    setQuery(value);
    setCursor(value.trim() ? undefined : active);
  }
  function move(path?: string) {
    if (!path) return;
    if (path === rows[index]?.path) target.current?.focus();
    else {
      focusAfterMove.current = true;
      setCursor(path);
    }
  }
  function choose(row: GitHubRow) {
    setCursor(row.path);
    if (row.folder) {
      const next = new Set(expanded);
      if (!next.delete(row.path)) next.add(row.path);
      setExpanded(next);
    } else if (loading !== row.path) open(row.path);
  }
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const row = rows[index];
    if (
      !row ||
      event.altKey ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    switch (event.key) {
      case 'Home':
        move(rows[0]?.path);
        break;
      case 'End':
        move(rows.at(-1)?.path);
        break;
      case 'ArrowUp':
        move(rows[index - 1]?.path);
        break;
      case 'ArrowDown':
        move(rows[index + 1]?.path);
        break;
      case 'ArrowLeft':
        if (row.folder && expanded.has(row.path)) choose(row);
        else if (!searching) move(parentFolder(row.path));
        break;
      case 'ArrowRight':
        if (row.folder) {
          if (expanded.has(row.path)) move(rows[index + 1]?.path);
          else choose(row);
        }
        break;
      case 'Escape':
        if (!searching) return;
        event.stopPropagation();
        filter('');
        search.current?.focus();
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  return (
    <div className='github-tree'>
      <div className='github-search'>
        <Search size={14} aria-hidden='true' />
        <input
          type='search'
          ref={search}
          aria-label={t.search}
          placeholder={t.search}
          autoComplete='off'
          spellCheck={false}
          value={query}
          onChange={(event) => filter(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              target.current?.focus();
            } else if (event.key === 'Enter' && searching && rows[0]) {
              event.preventDefault();
              choose(rows[0]);
            } else if (event.key === 'Escape' && query) {
              event.preventDefault();
              event.stopPropagation();
              filter('');
            }
          }}
        />
      </div>
      {searching && !rows.length && <output>{t.empty}</output>}
      <div
        ref={list}
        role='tree'
        tabIndex={-1}
        aria-label={t.label}
        onScroll={(event) => setTop(event.currentTarget.scrollTop)}
        onKeyDown={navigate}
      >
        <div role='presentation' style={{ height: rows.length * rowHeight }}>
          {treeWindow(rows.length, height, top, rowHeight, index).map((i) => {
            const row = rows[i]!;
            const { path, folder } = row;
            const shown = folder && expanded.has(path);
            const Icon = !folder
              ? DocumentTextIcon
              : shown
                ? FolderOpenIcon
                : FolderIcon;
            const pending = folder ? changed.has(path) : dirty.has(path);
            const name = folderName(path);
            const label = searching ? path : name;
            const status =
              path === loading ? t.loading : pending ? t.dirty : '';
            const parent = searching && parentFolder(path);
            return (
              <button
                type='button'
                role='treeitem'
                key={path}
                ref={i === index ? target : undefined}
                tabIndex={i === index ? 0 : -1}
                style={{
                  top: i * rowHeight,
                  height: rowHeight,
                  paddingInlineStart:
                    'min(' + (8 + (row.level - 1) * 14) + 'px, 35%)',
                }}
                title={path}
                aria-label={status ? label + ' · ' + status : label}
                aria-level={row.level}
                aria-posinset={row.position}
                aria-setsize={row.size}
                aria-expanded={folder ? shown : undefined}
                aria-current={active === path ? 'page' : undefined}
                aria-selected={!folder ? active === path : undefined}
                onFocus={() => setCursor(path)}
                onClick={() => choose(row)}
              >
                <Icon className='inline-icon' />
                <span className='ellipsis'>
                  <span className='ellipsis'>
                    {path === loading ? <Loading>{name}</Loading> : name}
                  </span>
                  {parent && <small className='ellipsis'>{parent}</small>}
                </span>
                {pending && <span className='github-changed' title={t.dirty} />}
                {folder && <ChevronDown size={14} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
});

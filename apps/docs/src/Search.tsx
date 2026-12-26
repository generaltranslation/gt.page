import { useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CornerDownLeft, Search, FileText, X } from 'lucide-react';
import { guides } from './guides';
import { products, type Product } from './navigation';
import { searchGuides } from './query';

export function SearchBox({
  product,
  inline = false,
  close,
}: {
  product: Product;
  inline?: boolean;
  close?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const results = searchGuides(
    guides.filter((item) => item.product === product),
    query
  );
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const expanded = !inline || (focused && !!query.trim());
  const label =
    product === 'page' ? 'Search help articles' : 'Search gt-grader docs';
  function update(value: string) {
    setQuery(value);
    setActive(0);
    list.current?.scrollTo(0, 0);
  }
  return (
    <div
      className={inline ? 'help-search' : 'search-box'}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <div className='query'>
        <Search size={inline ? 20 : 18} />
        <input
          ref={input}
          placeholder={label + '…'}
          aria-label={label}
          value={query}
          role='combobox'
          aria-autocomplete='list'
          aria-expanded={expanded}
          aria-controls={expanded ? 'results' : undefined}
          aria-activedescendant={
            expanded && results.length ? 'result-' + active : undefined
          }
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (inline && e.key === 'Escape') {
              if (query) update('');
              else e.currentTarget.blur();
              return;
            }
            if (!expanded || !results.length) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              (list.current?.children[active] as HTMLElement)?.click();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const next =
                (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) %
                results.length;
              setActive(next);
              list.current?.children[next]?.scrollIntoView({
                block: 'nearest',
              });
            }
          }}
        />
        {inline &&
          (query ? (
            <button
              type='button'
              className='icon'
              aria-label='Clear search'
              onClick={() => {
                update('');
                input.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          ) : (
            <kbd>⌘ K</kbd>
          ))}
      </div>
      {expanded && (
        <div className='matches'>
          <div
            className='results'
            ref={list}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- Search controls a list of rich links.
            role='listbox'
            aria-label='Pages'
            id='results'
          >
            {results.map(({ guide, title, hash }, i) => (
              <Link
                to='/$'
                params={{ _splat: guide.path }}
                hash={hash}
                key={guide.path}
                tabIndex={-1}
                // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A native option cannot link to a guide.
                role='option'
                id={'result-' + i}
                aria-selected={active === i}
                onMouseMove={() => setActive(i)}
                onClick={close}
              >
                <FileText size={16} />
                <span>
                  <small>{hash ? guide.label : products[product].name}</small>
                  {title}
                </span>
                {i === active && <CornerDownLeft size={15} />}
              </Link>
            ))}
          </div>
          {!results.length && (
            <output className='no-results'>
              No matches. Try a shorter search or a different word.
            </output>
          )}
        </div>
      )}
    </div>
  );
}

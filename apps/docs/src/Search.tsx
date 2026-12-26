import { useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { CornerDownLeft, Search, FileText } from 'lucide-react';
import { guides } from './guides';
import { products, type Product } from './navigation';
import { searchGuides } from './query';

export function SearchBox({
  product,
  close,
}: {
  product: Product;
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = searchGuides(
    guides.filter((item) => item.product === product),
    query
  );
  const list = useRef<HTMLDivElement>(null);
  const label = 'Search ' + products[product].name + ' docs';
  function update(value: string) {
    setQuery(value);
    setActive(0);
    list.current?.scrollTo(0, 0);
  }
  return (
    <>
      <div className='query'>
        <Search size={18} />
        <input
          placeholder={label + '…'}
          aria-label={label}
          value={query}
          role='combobox'
          aria-autocomplete='list'
          aria-expanded='true'
          aria-controls='results'
          aria-activedescendant={
            results.length ? 'result-' + active : undefined
          }
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (!results.length) return;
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
      </div>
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
    </>
  );
}

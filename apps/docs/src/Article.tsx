import { PencilSquareIcon } from '@heroicons/react/24/solid';
import { Link } from '@tanstack/react-router';
import { ChevronRight, ArrowUpRight, Link2 } from 'lucide-react';
import type { RootContent } from 'mdast';
import type { ReactNode } from 'react';
import { GitHubMark } from '../../page/src/workspace/BrandMarks';
import { byPath, editorUrl, guides, type Guide } from './guides';
import { repository } from './navigation';
import { CopyButton, PageActions } from './Controls';
import { Example } from './Example';

function render(nodes: RootContent[]): ReactNode {
  return nodes.map((node, key): ReactNode => {
    const children = 'children' in node ? render(node.children) : null;
    switch (node.type) {
      case 'text':
        return node.value;
      case 'paragraph':
        return <p key={key}>{children}</p>;
      case 'strong':
        return <strong key={key}>{children}</strong>;
      case 'emphasis':
        return <em key={key}>{children}</em>;
      case 'inlineCode':
        return <code key={key}>{node.value}</code>;
      case 'break':
        return <br key={key} />;
      case 'blockquote':
        return <blockquote key={key}>{children}</blockquote>;
      case 'list':
        return node.ordered ? (
          <ol key={key}>{children}</ol>
        ) : (
          <ul key={key}>{children}</ul>
        );
      case 'listItem':
        return <li key={key}>{children}</li>;
      case 'heading': {
        const id = node.data?.id;
        if (typeof id !== 'string') return <h3 key={key}>{children}</h3>;
        return (
          <h2 key={key} id={id}>
            <a href={'#' + id}>
              {children}
              <Link2 size={16} />
            </a>
          </h2>
        );
      }
      case 'link': {
        const [path, hash] = node.url.slice(1).split('#');
        if (node.url.startsWith('/') && path && byPath.has(path)) {
          return (
            <Link key={key} to='/$' params={{ _splat: path }} hash={hash}>
              {children}
            </Link>
          );
        }
        const href = node.url === 'https://gt.page' ? editorUrl : node.url;
        return (
          <a key={key} href={href} target='_blank' rel='noreferrer'>
            {children}
            <ArrowUpRight size={13} />
          </a>
        );
      }
      case 'table': {
        const [head, ...rows] = node.children;
        return (
          <div className='table-scroll' key={key}>
            <table>
              <thead>
                <tr>
                  {head?.children.map((cell, i) => (
                    <th key={i}>{render(cell.children)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {row.children.map((cell, j) => (
                      <td key={j}>{render(cell.children)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case 'code': {
        if (node.lang === 'example')
          return <Example key={key} sample={node.value} />;
        const html = node.data?.highlight;
        return (
          <figure className='code' key={key}>
            <figcaption>
              {node.lang === 'ts'
                ? 'TypeScript'
                : node.lang === 'js'
                  ? 'JavaScript'
                  : 'Terminal'}
              <CopyButton value={node.value} />
            </figcaption>
            <pre>
              {typeof html === 'string' ? (
                <code dangerouslySetInnerHTML={{ __html: html }} />
              ) : (
                <code>{node.value}</code>
              )}
            </pre>
          </figure>
        );
      }
      default:
        return null;
    }
  });
}

export function Article({ guide }: { guide: Guide }) {
  const related = guides.filter(
    (item) => item.product === guide.product && item !== guide
  );
  return (
    <article>
      <header className='article-header'>
        <h1>{guide.title}</h1>
        <p>{guide.description}</p>
        <div className='meta'>
          <time dateTime={guide.updated}>
            Last updated{' '}
            {new Date(guide.updated).toLocaleDateString('en-US', {
              timeZone: 'UTC',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </time>
          <PageActions guide={guide} />
        </div>
      </header>
      <div className='prose'>{render(guide.body)}</div>
      <nav className='related' aria-label='Next steps'>
        <h2>Next steps</h2>
        {related.map((item) => (
          <Link key={item.path} to='/$' params={{ _splat: item.path }}>
            <span>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </span>
            <ChevronRight size={16} />
          </Link>
        ))}
      </nav>
      <footer className='article-footer'>
        <a
          href={`${repository}/edit/main/apps/docs/content/${guide.file}`}
          target='_blank'
          rel='noreferrer noopener'
        >
          <PencilSquareIcon width={16} height={16} />
          Edit this page
        </a>
        <a
          href={`${repository}/issues/new?title=${encodeURIComponent('/' + guide.path)}`}
          target='_blank'
          rel='noreferrer noopener'
        >
          <GitHubMark />
          Report an issue on GitHub
        </a>
      </footer>
    </article>
  );
}

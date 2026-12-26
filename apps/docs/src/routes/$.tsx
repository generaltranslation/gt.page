import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { docsText } from '../docs-text.server';
import { byPath } from '../guides';
import { products } from '../navigation';
import { Documentation } from '../Documentation';

export const Route = createFileRoute('/$')({
  server: {
    handlers: {
      GET: ({ params, request, next }) =>
        docsText(params._splat ?? '', request) ?? next(),
    },
  },
  loader: ({ params }) => {
    const path = params._splat ?? '';
    if (path === 'page/start') {
      throw redirect({ to: '/$', params: { _splat: 'page' }, replace: true });
    }
    if (!byPath.has(path)) throw notFound();
    return path;
  },
  head: ({ loaderData }) => {
    const guide = byPath.get(loaderData ?? '');
    if (!guide) return {};
    return {
      links: [
        {
          rel: 'alternate',
          type: 'text/plain',
          href: '/' + guide.path + '.md',
        },
        { rel: 'describedby', href: '/llms.txt' },
      ],
      meta: [
        { title: guide.title + ' | ' + products[guide.product].name + ' Docs' },
        { name: 'description', content: guide.description },
      ],
    };
  },
  component: GuidePage,
});

function GuidePage() {
  const path = Route.useLoaderData();
  return <Documentation guide={byPath.get(path)!} />;
}

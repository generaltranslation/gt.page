import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { byPath } from '../guides';
import { products } from '../navigation';
import { Documentation } from '../Documentation';

export const Route = createFileRoute('/$')({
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

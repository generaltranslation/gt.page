import { createFileRoute, notFound } from '@tanstack/react-router';
import { byPath } from '../guides';
import { Documentation } from '../Documentation';

export const Route = createFileRoute('/$')({
  loader: ({ params }) => {
    const path = params._splat ?? '';
    if (path !== 'page' && !byPath.has(path)) throw notFound();
    return path;
  },
  head: ({ loaderData }) => {
    const guide = byPath.get(loaderData ?? '');
    if (loaderData === 'page')
      return {
        meta: [
          { title: 'gt.page Help Center' },
          {
            name: 'description',
            content:
              'Get help writing and saving documents, reviewing suggestions and working with Google Docs in gt.page.',
          },
        ],
      };
    if (!guide) return {};
    return {
      meta: [
        {
          title:
            guide.title +
            ' | ' +
            (guide.product === 'page'
              ? 'gt.page Help Center'
              : 'gt-grader Docs'),
        },
        { name: 'description', content: guide.description },
      ],
    };
  },
  component: GuidePage,
});
function GuidePage() {
  const path = Route.useLoaderData();
  return <Documentation guide={byPath.get(path)} />;
}

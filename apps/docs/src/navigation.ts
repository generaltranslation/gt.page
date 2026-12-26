export const productIds = ['page', 'grader'] as const;
export type Product = (typeof productIds)[number];
export const products = {
  page: { name: 'gt.page', description: 'Help Center' },
  grader: {
    name: 'gt-grader',
    description: 'JavaScript library',
  },
};
export const repository = 'https://github.com/gt-workshop/gt.page';

export const libraryGroups = [
  { title: 'Get Started', guides: [{ slug: 'index', updated: '2026-12-26' }] },
  { title: 'Guides', guides: [{ slug: 'checks', updated: '2026-12-26' }] },
  { title: 'Reference', guides: [{ slug: 'api', updated: '2026-12-26' }] },
];

function entry(
  product: Product,
  slug: string,
  group: string,
  updated?: string
) {
  return {
    product,
    slug,
    group,
    updated,
    path: slug === 'index' ? product : product + '/' + slug,
    file: product + '/' + slug + '.md',
  };
}

export const paths = [
  ...['start', 'writing', 'documents', 'google-docs'].map((slug) =>
    entry('page', slug, 'Help center')
  ),
  ...libraryGroups.flatMap(({ title, guides }) =>
    guides.map(({ slug, updated }) => entry('grader', slug, title, updated))
  ),
];

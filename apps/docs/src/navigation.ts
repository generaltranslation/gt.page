export const productIds = ['page', 'grader'] as const;
export type Product = (typeof productIds)[number];
export const products = {
  page: { name: 'GT Page', description: 'Document editor' },
  grader: { name: 'gt-grader', description: 'JavaScript library' },
};
export const repository = 'https://github.com/generaltranslation/gt.page';

export const groups = {
  page: [
    {
      title: 'Get Started',
      guides: [{ slug: 'index', updated: '2026-12-30' }],
    },
    {
      title: 'Guides',
      guides: [
        { slug: 'documents', updated: '2026-12-30' },
        { slug: 'google-docs', updated: '2026-12-30' },
      ],
    },
    {
      title: 'Reference',
      guides: [{ slug: 'writing', updated: '2026-12-30' }],
    },
  ],
  grader: [
    {
      title: 'Get Started',
      guides: [{ slug: 'index', updated: '2026-12-26' }],
    },
    { title: 'Guides', guides: [{ slug: 'checks', updated: '2026-12-26' }] },
    { title: 'Reference', guides: [{ slug: 'api', updated: '2026-12-26' }] },
  ],
};

export const paths = productIds.flatMap((product) =>
  groups[product].flatMap(({ title, guides }) =>
    guides.map(({ slug, updated }) => ({
      product,
      slug,
      updated,
      group: title,
      path: slug === 'index' ? product : product + '/' + slug,
      file: product + '/' + slug + '.md',
    }))
  )
);

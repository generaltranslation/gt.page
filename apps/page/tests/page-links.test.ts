import assert from 'node:assert/strict';
import test from 'node:test';
import { headingIndex } from '../src/editor/headings.ts';
import { findPage, repositoryPages } from '../src/library/pageLinks.ts';

function check(paths: string[], source: string, links: [string, string?][]) {
  const pages = repositoryPages(paths);
  for (const [href, path] of links)
    assert.equal(findPage(pages, source, href), path, href);
}

test('relative links find files with or without an extension', () => {
  check(
    [
      'README.md',
      'docs/index.md',
      'docs/setup.mdx',
      'docs/api/index.mdx',
      'docs/api/Client #1.md',
      'docs/logo.png',
    ],
    'docs/index.md',
    [
      ['./setup.mdx', 'docs/setup.mdx'],
      ['setup', 'docs/setup.mdx'],
      ['./setup/?tab=npm#install', 'docs/setup.mdx'],
      ['./api', 'docs/api/index.mdx'],
      ['api/Client%20%231.md', 'docs/api/Client #1.md'],
      ['../README.md', 'README.md'],
      ['../../README.md'],
      ['./missing'],
      ['./logo.png'],
      ['#install'],
      ['?tab=npm'],
      ['./%ff'],
    ]
  );
});

test('site paths start from the nearest folder that contains the page', () => {
  const pages = [
    'content/grader/api.md',
    'content/grader/index.md',
    'content/page/index.md',
    'examples/grader/api.md',
  ];
  check(pages, 'content/grader/index.md', [
    ['/grader/api#usage', 'content/grader/api.md'],
    ['/page', 'content/page/index.md'],
    ['/docs/grader/api', 'content/grader/api.md'],
    ['/content/grader/api.md', 'content/grader/api.md'],
    ['/pricing'],
    ['/'],
  ]);
  check(pages, 'examples/README.md', [
    ['/grader/api', 'examples/grader/api.md'],
  ]);
});

test('route groups, optional parameters and sort prefixes are not in the address', () => {
  check(
    [
      'docs/(app)/[framework]/01-start/02-install.mdx',
      'docs/api/versions/2026-03-06.v1/files.mdx',
      'docs/ui/layouts/index.mdx',
      'docs/ui/layouts/page.mdx',
      'docs/guide/page.mdx',
    ],
    'docs/index.mdx',
    [
      ['/docs/start/install', 'docs/(app)/[framework]/01-start/02-install.mdx'],
      [
        '/docs/api/versions/2026-03-06.v1/files',
        'docs/api/versions/2026-03-06.v1/files.mdx',
      ],
      ['/docs/ui/layouts', 'docs/ui/layouts/index.mdx'],
      ['/docs/ui/layouts/page', 'docs/ui/layouts/page.mdx'],
      ['/docs/guide', 'docs/guide/page.mdx'],
    ]
  );
});

test('a default locale or version can be missing from the link, never swapped', () => {
  const pages = ['en-US', 'ja'].flatMap((locale) =>
    ['v9/start', 'v12/start', 'v12/functions/is'].map(
      (page) => `docs/${locale}/cli/${page}.mdx`
    )
  );
  check(pages, 'docs/ja/overview.mdx', [
    ['/docs/cli/v9/start', 'docs/ja/cli/v9/start.mdx'],
    ['/docs/cli/start', 'docs/ja/cli/v12/start.mdx'],
    ['/docs/cli/v13/start'],
    // A short page name can look like a locale.
    ['/docs/cli/v12/functions/tx'],
  ]);
  check(pages, 'docs/en-US/cli/v9/start.mdx', [
    ['/docs/cli/start', 'docs/en-US/cli/v9/start.mdx'],
  ]);
});

test('translated files link to pages in the same language', () => {
  const pages = ['a.mdx', 'a.ja.mdx', 'b.mdx', 'b.ja.mdx', 'c.mdx', 'c.fr.mdx'];
  check(pages, 'a.ja.mdx', [
    ['./b', 'b.ja.mdx'],
    ['./c', 'c.mdx'],
  ]);
  check(pages, 'a.mdx', [['/b', 'b.mdx']]);
});

test('heading links use GitHub ids, repeats and custom ids', () => {
  const titles = [
    'What’s new?',
    'Usage',
    'Usage',
    'Install the CLI [#setup]',
    'Deploy {#ship-it}',
    'Search {/* #find */}',
    'Café & crème',
  ];
  for (const [hash, index] of [
    ['#whats-new', 0],
    ['#usage', 1],
    ['#usage-1', 2],
    ['#setup', 3],
    ['#ship-it', 4],
    ['#find', 5],
    ['#caf%C3%A9--cr%C3%A8me', 6],
    ['#install-the-cli', -1],
    ['#%ff', -1],
    ['#', -1],
  ] as const)
    assert.equal(headingIndex(titles, hash), index, hash);
});

import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  Link,
} from '@tanstack/react-router';
import style from '../docs.css?url';
import textFont from '../../../page/public/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'GT Page Docs' },
    ],
    links: [
      { rel: 'icon', href: '/gt-logo.svg' },
      {
        rel: 'preload',
        as: 'font',
        href: textFont,
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      { rel: 'stylesheet', href: style },
    ],
  }),
  component: () => (
    <html lang='en-US' suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('gt-docs-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`,
          }}
        />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
  notFoundComponent: () => (
    <main className='missing'>
      <h1>Page not found</h1>
      <p>Choose a documentation section to continue.</p>
      <Link to='/$' params={{ _splat: 'page' }}>
        GT Page
      </Link>{' '}
      ·{' '}
      <Link to='/$' params={{ _splat: 'grader' }}>
        gt-grader
      </Link>
    </main>
  ),
});

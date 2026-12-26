import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import { locale } from '../editor/locale';
import baseStyle from '../workspace/host.css?url';
import surfaceStyle from '../editor/surfaces.css?url';
import pageStyle from '../editor/page.css?url';
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'gt.page' },
    ],
    links: [
      { rel: 'icon', href: '/gt-logo.svg' },
      {
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        href: '/fonts/KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
        crossOrigin: 'anonymous',
      },
      { rel: 'stylesheet', href: baseStyle },
      { rel: 'stylesheet', href: pageStyle },
      { rel: 'stylesheet', href: surfaceStyle },
    ],
  }),
  component: () => (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('gt-page-theme')||'light'}catch{}`,
          }}
        />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  ),
});

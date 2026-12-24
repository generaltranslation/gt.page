import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import baseStyle from '../host.css?url'
import pageStyle from '../editor/page.css?url'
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
        href: 'https://generaltranslation.com/_next/static/immutable/media/KatagamiText-s.p.0pcx5ymlqbm5x.woff2',
        crossOrigin: 'anonymous',
      },
      { rel: 'stylesheet', href: baseStyle },
      { rel: 'stylesheet', href: pageStyle },
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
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
})

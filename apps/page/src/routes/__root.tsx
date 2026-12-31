import appearance from '../workspace/appearance.js?raw';
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { locale } from '../editor/locale';
import { availableDownloads } from '../library/download.server';
import { detectDownload } from '../library/downloads';
import { DownloadGuide } from '../workspace/DownloadPage';
import baseStyle from '../workspace/host.css?url';
import surfaceStyle from '../editor/surfaces.css?url';
import pageStyle from '../editor/page.css?url';

// Name the visitor's platform in the first HTML, so the link doesn't change
// once the page loads. The browser refines it after hydration.
const requestedDownload = createIsomorphicFn().server(async () => {
  try {
    const request = getRequest();
    return {
      target: detectDownload({
        userAgent: request.headers.get('user-agent') ?? '',
      }),
      available: await availableDownloads(request),
    };
  } catch {
    // Rendering without a request, as the tests do, keeps the neutral link.
    return undefined;
  }
});

export const Route = createRootRoute({
  loader: () => requestedDownload(),
  headers: () => ({ Vary: 'User-Agent' }),
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'GT Page' },
    ],
    links: [
      { rel: 'icon', href: '/gt-logo.svg' },
      { rel: 'preload', as: 'image', href: '/gt-logo.svg' },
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
            __html: appearance,
          }}
        />
      </head>
      <body>
        <DownloadGuide request={Route.useLoaderData()}>
          <Outlet />
        </DownloadGuide>
        <Scripts />
      </body>
    </html>
  ),
});

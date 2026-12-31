import { createRouter } from '@tanstack/react-router';
import { sourceUrl } from './library/sourceUrl';
import { routeTree } from './routeTree.gen';
export function getRouter() {
  // Vercel redirects repeated slashes to one before SSR. Preserve that form
  // for this request so the server doesn't redirect back to the original URL.
  // Client navigation still writes the full, copyable https:// address.
  let publicPrefix = '/https://';
  return createRouter({
    routeTree,
    rewrite: {
      input: ({ url }) => {
        const source = sourceUrl(url.pathname, url.search);
        if (!source) return;
        if (import.meta.env.SSR)
          publicPrefix = /^\/https:\/[^/]/i.test(url.pathname)
            ? '/https:/'
            : '/https://';
        const query = source.indexOf('?');
        const end = query < 0 ? source.length : query;
        url.pathname = '/https/' + source.slice('https://'.length, end);
        url.search = source.slice(end);
        return url;
      },
      output: ({ url }) => {
        if (!url.pathname.startsWith('/https/')) return;
        const address = new URL(url);
        address.pathname = publicPrefix + url.pathname.slice('/https/'.length);
        return address;
      },
    },
  });
}
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

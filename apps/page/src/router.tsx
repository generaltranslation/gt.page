import { createRouter } from '@tanstack/react-router';
import { sourceUrl } from './library/sourceUrl';
import { routeTree } from './routeTree.gen';
export function getRouter() {
  return createRouter({
    routeTree,
    // Route matching collapses repeated slashes. Use a single slash internally
    // and keep the full, copyable https:// URL in the address bar.
    rewrite: {
      input: ({ url }) => {
        const source = sourceUrl(url.pathname, url.search);
        if (!source) return;
        const query = source.indexOf('?');
        const end = query < 0 ? source.length : query;
        url.pathname = '/https/' + source.slice('https://'.length, end);
        url.search = source.slice(end);
        return url;
      },
      output: ({ url }) => {
        if (!url.pathname.startsWith('/https/')) return;
        const address = new URL(url);
        address.pathname = '/https://' + url.pathname.slice('/https/'.length);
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

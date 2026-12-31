import { markdownFile } from './markdownAddress.ts';

type Route = readonly string[];

// A Markdown file in a repository, with the addresses its site might use.
export type RepositoryPage = {
  path: string;
  // Every folder that normally appears in the address.
  exact: Route;
  // Without the locale and version, for sites that add their own default.
  short: Route;
  // Set by a translated filename, such as guide.ja.mdx.
  locale?: string;
};

const localeCode = /^[a-z]{2}(?:-[a-z]{2,4})?$/i;
const versionFolder = /^v\d+(?:\.\d+)*$/i;

// Frameworks leave route groups, optional parameters and sort prefixes out of
// an address: docs/(app)/[framework]/01-start.mdx is served at /docs/start.
function routeSegments(parts: Route) {
  return parts
    .filter((name) => !/^(?:\(.*\)|\[.*\])$/.test(name))
    .map((name) => name.replace(/^\d{1,2}[-.](?=\D)/, '').toLowerCase());
}

function repositoryPage(path: string): RepositoryPage {
  const folders = path.split('/');
  let name = folders.pop()!.replace(/\.(?:mdx?|markdown)$/i, '');
  const suffix = /\.([^.]+)$/.exec(name)?.[1];
  const locale = suffix && localeCode.test(suffix) ? suffix : undefined;
  if (locale) name = name.slice(0, -locale.length - 1);
  const index = /^(?:index|readme)$/i.test(name);
  const shared = folders.filter(
    (folder) => !localeCode.test(folder) && !versionFolder.test(folder)
  );
  return {
    path,
    exact: routeSegments(index ? folders : [...folders, name]),
    // Next.js serves folder/page.mdx at /folder.
    short: routeSegments(index || name === 'page' ? shared : [...shared, name]),
    locale,
  };
}

export function repositoryPages(paths: readonly string[]): RepositoryPage[] {
  return paths.filter(markdownFile).map(repositoryPage);
}

function sameRoute(a: Route, b: Route) {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

function sharedFolders(a: string, b: string) {
  const first = a.split('/').slice(0, -1);
  const second = b.split('/');
  const end = first.findIndex((name, i) => name !== second[i]);
  return end < 0 ? first.length : end;
}

// Translations and versions can share an address. Prefer the language of the
// linking page, then the closest file, then the latest version.
function closest(pages: readonly RepositoryPage[], from: RepositoryPage) {
  const language = ({ locale }: RepositoryPage) =>
    locale === from.locale ? 2 : locale ? 0 : 1;
  return pages.toSorted(
    (a, b) =>
      language(b) - language(a) ||
      sharedFolders(b.path, from.path) - sharedFolders(a.path, from.path) ||
      b.path.localeCompare(a.path, 'en', { numeric: true })
  )[0]?.path;
}

// Resolve . and .. from a folder. Links can't climb out of the repository.
function joinPath(folders: Route, parts: Route) {
  const path = [...folders];
  for (const part of parts) {
    if (part === '..') {
      if (!path.length) return;
      path.pop();
    } else if (part && part !== '.') path.push(part);
  }
  return path.join('/');
}

function decodePath(href: string) {
  try {
    return decodeURIComponent(href.split(/[?#]/, 1)[0]!);
  } catch {
    // Malformed percent encoding.
    return '';
  }
}

// Find the file behind a relative link or a site path such as /docs/start.
export function findPage(
  pages: readonly RepositoryPage[],
  source: string,
  href: string
): string | undefined {
  const address = decodePath(href);
  if (!address) return;
  const sitePath = address.startsWith('/');
  const folders = sitePath ? [] : source.split('/').slice(0, -1);
  const path = joinPath(folders, address.split('/'));
  if (!path) return;
  if (pages.some((page) => page.path === path)) return path;

  const from = repositoryPage(source);
  const target = repositoryPage(path);
  if (!sitePath) {
    for (const kind of ['exact', 'short'] as const) {
      const matches = pages.filter((page) =>
        sameRoute(page[kind], target[kind])
      );
      if (matches.length) return closest(matches, from);
    }
    return;
  }

  // The site's root is a folder above the linking page. Try the nearest first.
  // Some sites also add a first segment that isn't a folder, such as /docs.
  for (const tail of [target.exact, target.exact.slice(1)]) {
    if (!tail.length) return;
    for (const kind of ['exact', 'short'] as const) {
      for (let depth = from[kind].length; depth >= 0; depth--) {
        const route = [...from[kind].slice(0, depth), ...tail];
        const matches = pages.filter((page) => sameRoute(page[kind], route));
        if (matches.length) return closest(matches, from);
      }
    }
  }
}

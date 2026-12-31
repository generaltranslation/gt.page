import { UserError } from '../editor/locale.ts';
import { githubCommitErrors } from './errors.ts';
import { GitHubAccessError, githubFile, type GitHubFile } from './github.ts';
import { encodePath, githubApi } from './githubCommit.ts';
import { findPage, repositoryPages, type RepositoryPage } from './pageLinks.ts';

type Tree = {
  // The raw URL of the repository's root on one branch, tag or commit.
  root: string;
  pages: RepositoryPage[];
  expires: number;
};

const lifetime = 5 * 60_000;

async function readTree(
  source: GitHubFile,
  token: string | undefined,
  signal: AbortSignal
): Promise<Tree> {
  const { origin, pathname } = new URL(source.rawUrl);
  const [, owner, repo, ...parts] = pathname.split('/');
  const named = /^\/[^/]+\/[^/]+\/refs\/(?:heads|tags)\//.test(pathname);
  // A URL doesn't mark where a branch containing slashes ends. Git doesn't
  // allow both a and a/b as branches, so the first match is the right one.
  for (let end = named ? 3 : 1; end < parts.length; end++) {
    const ref = parts.slice(0, end);
    try {
      const data = await githubApi(
        `/repos/${owner}/${repo}/git/trees/${ref.join('%2F')}?recursive=1`,
        token,
        signal
      );
      const { tree } = data as { tree?: { path?: unknown; type?: unknown }[] };
      if (!Array.isArray(tree))
        throw new UserError(githubCommitErrors.unavailable);
      const paths = tree.flatMap(({ path, type }) =>
        type === 'blob' && typeof path === 'string' ? [path] : []
      );
      return {
        root: [origin, owner, repo, ...ref, ''].join('/'),
        pages: repositoryPages(paths),
        expires: Date.now() + lifetime,
      };
    } catch (error) {
      const missing =
        error instanceof GitHubAccessError && error.status === 404;
      if (!missing || end === parts.length - 1) throw error;
    }
  }
  throw new UserError(githubCommitErrors.missing);
}

// One request lists every page on a branch, so following more links from the
// same repository needs no lookup.
export function createGitHubPages() {
  let trees: Tree[] = [];
  return {
    async find(
      source: GitHubFile,
      href: string,
      token: string | undefined,
      signal: AbortSignal
    ): Promise<GitHubFile | undefined> {
      trees = trees.filter((tree) => tree.expires > Date.now());
      let tree = trees.find(({ root }) => source.rawUrl.startsWith(root));
      if (!tree) {
        tree = await readTree(source, token, signal);
        trees.push(tree);
      }
      const { root, pages } = tree;
      const from = decodeURIComponent(source.rawUrl.slice(root.length));
      const path = findPage(pages, from, href);
      return path === undefined
        ? undefined
        : githubFile(root + encodePath(path));
    },
    clear() {
      trees = [];
    },
  };
}

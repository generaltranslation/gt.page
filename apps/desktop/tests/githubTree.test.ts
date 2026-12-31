import assert from 'node:assert/strict';
import test from 'node:test';
import { client } from './githubFixture.ts';
import { GitHubError, type GitHubCall } from '../src/githubApi.ts';
import { markdownPaths } from '../src/githubTree.ts';

const repo = 'org/project';
const base = '/repos/' + repo;
const branch = 'docs/next';
const root = 'a'.repeat(40);
const docs = 'b'.repeat(40);
const guide = 'c'.repeat(40);
const tree = base + '/git/trees/';
const recursive = '?recursive=1';
const first = tree + 'docs%2Fnext' + recursive;

function file(path: string, mode = '100644') {
  return { type: 'blob', path, mode };
}
function folder(path: string, sha: string) {
  return { type: 'tree', mode: '040000', path, sha };
}
function truncated(sha: string) {
  return { sha, truncated: true, tree: [file('incomplete.md')] };
}

test('a large repository needs just one request when the recursive tree fits', async () => {
  const paths = Array.from({ length: 10_000 }, (_, i) => `docs/${i}/readme.md`);
  let requests = 0;
  const result = await markdownPaths(
    async (url, write) => {
      requests++;
      assert.equal(url, first);
      assert.equal(write, undefined);
      return {
        sha: root,
        truncated: false,
        tree: paths.flatMap((path) => [file(path), file(path + '.svg')]),
      };
    },
    base,
    branch
  );
  assert.equal(requests, 1);
  assert.deepEqual(result.files, paths);
});

test('truncated listings split only affected directories and reuse identical subtrees at every path', async () => {
  const requests: string[] = [];
  const call: GitHubCall = async (url, write) => {
    assert.equal(write, undefined);
    requests.push(url);
    switch (url) {
      case first:
        return truncated(root);
      case tree + root:
        return {
          sha: root,
          truncated: false,
          tree: [
            file('README.MD'),
            file('symlink.md', '120000'),
            { type: 'commit', path: 'module.md', mode: '160000' },
            folder('docs', docs),
            folder('copy', docs),
            folder('../escape', guide),
          ],
        };
      case tree + docs + recursive:
        return truncated(docs);
      case tree + docs:
        return {
          sha: docs,
          truncated: false,
          tree: [file('FAQ.md'), folder('Guide #1', guide)],
        };
      case tree + guide + recursive:
        return {
          sha: guide,
          truncated: false,
          tree: [
            folder('nested', 'd'.repeat(40)),
            file('nested/intro.mdx', '100755'),
            file('nested/notes.markdown'),
            file('nested/alias.md', '120000'),
            file('nested/style.css'),
            file('nested/.git/internals.md'),
          ],
        };
      default:
        assert.fail(url);
    }
  };
  assert.deepEqual(await markdownPaths(call, base, branch), {
    files: [
      'README.MD',
      'docs/FAQ.md',
      'docs/Guide #1/nested/intro.mdx',
      'docs/Guide #1/nested/notes.markdown',
      'copy/FAQ.md',
      'copy/Guide #1/nested/intro.mdx',
      'copy/Guide #1/nested/notes.markdown',
    ],
  });
  assert.deepEqual(requests, [
    first,
    tree + root,
    tree + docs + recursive,
    tree + docs,
    tree + guide + recursive,
  ]);
});

test('the transport size cap also falls back, but a truncated shallow tree fails the whole listing', async () => {
  const shallow = { sha: root, truncated: false, tree: [file('README.md')] };
  const call: GitHubCall = async (url) => {
    if (url === first) throw new GitHubError('large');
    assert.equal(url, tree + 'docs%2Fnext');
    return shallow;
  };
  assert.deepEqual(await markdownPaths(call, base, branch), {
    files: ['README.md'],
  });
  shallow.truncated = true;
  await assert.rejects(markdownPaths(call, base, branch), { code: 'large' });
});

test('bad child IDs, mismatched snapshots and cyclic trees cannot return a partial result', async () => {
  for (const invalid of ['id', 'snapshot', 'cycle']) {
    const call: GitHubCall = async (url) => {
      if (url === first) return truncated(root);
      if (url === tree + root)
        return {
          sha: root,
          truncated: false,
          tree: [
            file('README.md'),
            folder('docs', invalid === 'id' ? '../bad' : docs),
          ],
        };
      if (url === tree + docs + recursive)
        return invalid === 'snapshot'
          ? { sha: guide, tree: [] }
          : truncated(docs);
      assert.equal(url, tree + docs);
      return { sha: docs, truncated: false, tree: [folder('docs', docs)] };
    };
    await assert.rejects(markdownPaths(call, base, branch), {
      code: 'unavailable',
    });
  }
});

test('abort and rate-limit errors stop the authenticated tree walk before the next directory', async () => {
  for (const code of ['cancelled', 'limit'] as const) {
    const controller = new AbortController();
    const calls: string[] = [];
    const github = client(async (url) => {
      if (url === '/user') return { login: 'writer' };
      calls.push(url);
      if (url === first) return truncated(root);
      if (url === tree + root)
        return {
          sha: root,
          truncated: false,
          tree: [folder('docs', docs), folder('guide', guide)],
        };
      if (code === 'limit') throw new GitHubError('limit');
      controller.abort();
      return { sha: docs, truncated: false, tree: [file('intro.md')] };
    });
    await github.connect();
    assert.deepEqual(
      await github.send({ action: 'files', repo, branch }, controller.signal),
      { error: code }
    );
    assert.deepEqual(calls, [first, tree + root, tree + docs + recursive]);
    github.close();
  }
});

test('a pathological directory fan-out cannot exhaust the account request budget', async () => {
  let subtrees = 0;
  const call: GitHubCall = async (url) => {
    if (url === first) return truncated(root);
    if (url === tree + root)
      return {
        sha: root,
        truncated: false,
        tree: Array.from({ length: 1000 }, (_, index) =>
          folder('d' + index, index.toString(16).padStart(40, '0'))
        ),
      };
    subtrees++;
    return {
      sha: url.slice(tree.length, -recursive.length),
      truncated: false,
      tree: [file('page.md')],
    };
  };
  await assert.rejects(markdownPaths(call, base, branch), { code: 'large' });
  assert.equal(subtrees, 512);
});

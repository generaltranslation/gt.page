import assert from 'node:assert/strict';
import test from 'node:test';
import type { githubRequest } from '../src/library/githubAccount.ts';
import {
  followProjectLink,
  projectFile,
  projectFiles,
} from '../src/library/githubProject.ts';
import type { GitHubRequests } from '../src/library/githubProtocol.ts';
import { pushEdits } from '../src/library/githubSync.ts';
import { resumeTarget } from '../src/library/githubTargets.ts';
import {
  belongsTo,
  importProject,
  loadWorkspace,
  projectsFor,
  saveWorkspace,
} from '../src/library/githubWorkspace.ts';

const login = 'editor';
const source = { name: 'org/docs', branch: 'main', private: true };
const signal = new AbortController().signal;
type Request = GitHubRequests[keyof GitHubRequests];
const pages = [
  'content/en/intro.md',
  'content/en/setup.mdx',
  'content/ja/setup.mdx',
];
function server() {
  const calls: Request[] = [];
  const request = (async (action: Request) => {
    calls.push(action);
    if (action.action === 'files') return { files: pages };
    if (action.action === 'read')
      return { text: '# Page\n\nHello\n', sha: '1'.repeat(40) };
    if (action.action === 'branch') return { sha: '2'.repeat(40) };
    assert.fail('No writes during import or navigation');
  }) as typeof githubRequest;
  return { calls, request };
}

test('repository workspaces resume by login and repo and never inherit a schedule', async (t) => {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  });
  t.after(() => Reflect.deleteProperty(globalThis, 'localStorage'));
  const project = importProject(login, source);
  assert.equal(project.interval, 0);
  assert.equal(project.base, 'main');
  assert.equal(project.project, true);
  assert.match(project.branch, /^editor\/gt-page\/[a-f0-9]{12}$/);
  saveWorkspace(project);
  assert.deepEqual(loadWorkspace(login), project);
  const company = importProject(login, { ...source, name: 'org/company' });
  saveWorkspace(company);
  assert.deepEqual(projectsFor(login), [company, project]);
  assert.deepEqual(importProject(login, source), project);
  assert.notEqual(importProject(login, source, true).branch, project.branch);
  assert.notEqual(
    importProject(login, { ...source, branch: 'trunk' }).branch,
    project.branch
  );
  assert.deepEqual(projectsFor('other'), []);
  assert.throws(() => saveWorkspace({ ...project, interval: 5 }));
  assert.throws(() => saveWorkspace({ ...project, branch: 'main' }));
  assert.throws(() => saveWorkspace({ ...project, published: 7 }));
  assert.throws(() =>
    saveWorkspace({ ...project, published: -1, base: undefined })
  );
  const published = { ...project, published: 7, base: undefined };
  saveWorkspace(published);
  const { request } = server();
  const restored = await resumeTarget(
    login,
    { ...project, path: pages[0]! },
    request
  );
  assert.equal(restored.branch, published.branch);
  assert.equal(restored.published, 7);
  assert.equal(restored.project, true);
  assert.equal(restored.base, undefined);
  assert.equal(restored.interval, 0);
});

test('import lists paths only and follows relative links on the same target before a branch exists', async () => {
  const project = importProject(login, source);
  const { calls, request } = server();
  const paths = await projectFiles(project, signal, request);
  assert.deepEqual(calls, [
    { action: 'files', repo: source.name, branch: 'main' },
  ]);
  const first = await projectFile(project, [], pages[0]!, signal, request);
  assert.equal(first.kind, 'draft');
  assert.ok(belongsTo(first.doc, project));
  assert.equal(first.doc.githubAccess, 'private');
  assert.equal(first.doc.githubSource, '# Page\n\nHello\n');
  const other = await followProjectLink(
    project,
    paths,
    first.doc,
    './setup.mdx#install',
    [first.doc],
    signal,
    request
  );
  assert.equal(other.kind, 'draft');
  assert.equal(other.doc.githubTarget?.path, pages[1]);
  assert.equal(other.doc.githubTarget?.branch, project.branch);
  assert.equal(other.doc.importFormat, 'mdx');
  const dirty = { ...other.doc, githubDirty: true };
  const docs = [first.doc, dirty];
  assert.deepEqual(
    await projectFile(project, docs, pages[1]!, signal, request),
    { kind: 'resume', id: dirty.id }
  );
  assert.deepEqual(
    await followProjectLink(
      project,
      paths,
      first.doc,
      './setup',
      docs,
      signal,
      request
    ),
    { kind: 'resume', id: dirty.id }
  );
  assert.deepEqual(
    calls.slice(1),
    pages.slice(0, 2).map((path) => ({
      action: 'read',
      repo: source.name,
      branch: 'main',
      path,
    }))
  );
  const pushed = { ...project, base: undefined };
  await projectFiles(pushed, signal, request);
  assert.deepEqual(calls.at(-1), {
    action: 'files',
    repo: source.name,
    branch: project.branch,
  });
  assert.equal(
    belongsTo(dirty, { ...pushed, project: undefined, interval: 5 }),
    false
  );
  assert.equal(belongsTo(dirty, importProject(login, source, true)), false);
});

test('a published workspace rechecks its PR head before any follow-up push', async () => {
  const workspace = {
    ...importProject(login, source),
    base: undefined,
    published: 42,
  };
  const calls: Request[] = [];
  const request = (async (r: Request) => {
    calls.push(r);
    return {
      repo: source.name,
      branch: 'redirected',
      files: [],
      title: 'Review',
    };
  }) as typeof githubRequest;
  const edits = [{ id: 'chapter', path: pages[0]!, text: 'a change' }];
  await assert.rejects(
    pushEdits(
      { ...workspace, interval: 1 },
      edits,
      'Update',
      true,
      signal,
      request
    )
  );
  assert.deepEqual(calls, []);
  await assert.rejects(
    pushEdits(workspace, edits, 'Update', false, signal, request)
  );
  assert.deepEqual(calls, [{ action: 'pull', repo: source.name, number: 42 }]);
});

test('cancelling a slow repository read prevents opening it in a different workspace', async () => {
  const project = importProject(login, source);
  const controller = new AbortController();
  const request = (async () => {
    controller.abort();
    return { text: 'Outdated', sha: '3'.repeat(40) };
  }) as typeof githubRequest;
  await assert.rejects(
    projectFile(project, [], pages[0]!, controller.signal, request),
    { name: 'AbortError' }
  );
});

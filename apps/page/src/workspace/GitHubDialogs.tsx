import { lazy, Suspense } from 'react';
import type { GitHubRepo } from '../library/githubProtocol';
import type { PageDocument } from '../library/storage';
import {
  belongsTo,
  importProject,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import { GitHubOpen } from './GitHubOpen';
import { GitHubLookup, GitHubResume } from './GitHubTarget';
import { GitHubAccountSettings, GitHubSettings } from './GitHubSettings';
import type { GitHubSync } from './useGitHubSync';

const GitHubCommit = lazy(async () => ({
  default: (await import('./GitHubCommit')).GitHubCommit,
}));
const GitHubFiles = lazy(async () => ({
  default: (await import('./GitHubFiles')).GitHubFiles,
}));

export type GitAction =
  | 'account'
  | 'open'
  | 'repos'
  | 'import'
  | 'importLookup'
  | 'publish'
  | 'lookup'
  | 'resume'
  | 'commit'
  | 'link'
  | 'settings'
  | 'new'
  | 'copy'
  | 'review'
  | 'refresh'
  | GitHubRepo;

export function GitHubDialogs({
  action,
  login,
  go,
  sync,
  close,
  disconnect,
  doc,
  docs,
  add,
  resume,
  refresh,
  committed,
  openLatest,
}: {
  action: GitAction;
  login: string;
  go: (action: GitAction) => void;
  sync: GitHubSync;
  close: () => void;
  disconnect: () => void;
  doc: PageDocument;
  docs: readonly PageDocument[];
  add: (draft: PageDocument) => void;
  resume: (id: string) => void;
  refresh: (draft: PageDocument) => void;
  committed: (text: string) => void;
  openLatest: (content: PageDocument['content'], text: string) => Promise<void>;
}) {
  const w = sync.workspace;
  if (action === 'account')
    return (
      <GitHubAccountSettings
        login={login}
        current={w}
        go={go}
        open={() => {
          if (!w?.project) return go('open');
          close();
          sync.setShowProject(true);
        }}
        disconnect={disconnect}
        close={close}
      />
    );
  if (action === 'commit' && !doc.githubTarget)
    return (
      <Suspense fallback={null}>
        <GitHubCommit
          key={doc.id}
          doc={doc}
          login={login}
          close={close}
          committed={committed}
          openLatest={openLatest}
        />
      </Suspense>
    );
  function select(next: GitHubWorkspace) {
    sync.select(next);
    if (next.project) close();
    else go('open');
  }
  function enter(source: GitHubRepo) {
    select(importProject(login, source));
  }
  if (action === 'lookup' || action === 'importLookup')
    return (
      <GitHubLookup
        login={login}
        choose={action === 'importLookup' ? enter : go}
        save={select}
        close={close}
      />
    );
  if (action === 'resume' && doc.githubTarget && !belongsTo(doc, w)) {
    return (
      <GitHubResume
        login={login}
        target={doc.githubTarget}
        save={(next) => {
          sync.select(next);
          close();
        }}
        close={close}
      />
    );
  }
  const source =
    typeof action === 'object'
      ? action
      : action === 'settings'
        ? w?.source
        : undefined;
  if (source)
    return (
      <GitHubSettings
        login={login}
        source={source}
        current={w?.source.name === source.name ? w : undefined}
        changeRepo={() => go('repos')}
        close={close}
        save={select}
      />
    );
  if (
    w &&
    (action === 'new' ||
      action === 'copy' ||
      action === 'review' ||
      (action === 'publish' && w.project) ||
      action === 'resume' ||
      (action === 'refresh' && belongsTo(doc, w)))
  )
    return (
      <Suspense fallback={null}>
        <GitHubFiles
          action={action === 'resume' ? 'review' : action}
          workspace={w}
          close={close}
          docs={docs}
          doc={doc}
          add={add}
          openLatest={openLatest}
          submit={sync.push}
          created={sync.published}
        />
      </Suspense>
    );
  return (
    <GitHubOpen
      key={!w || action === 'repos' || action === 'import' ? 'repos' : 'files'}
      login={login}
      drafts={docs}
      add={add}
      workspace={action === 'repos' || action === 'import' ? undefined : w}
      importing={action === 'import'}
      startImport={() => go('import')}
      resume={resume}
      close={close}
      select={action === 'import' ? enter : go}
      create={() => go('new')}
      settings={() => go('settings')}
      lookup={() => go(action === 'import' ? 'importLookup' : 'lookup')}
      refresh={refresh}
    />
  );
}

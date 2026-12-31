import { Loading } from '../editor/Surfaces';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CloudUpload,
  FilePlus2,
  GitBranch,
  GitBranchPlus,
  GitPullRequest,
  RefreshCw,
} from 'lucide-react';
import { countMessage, formatMessage, userMessage } from '../editor/locale';
import { projectFile, projectFiles } from '../library/githubProject';
import {
  belongsTo,
  importProject,
  syncErrors,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import type { PageDocument } from '../library/storage';
import type { GitHubSync } from './useGitHubSync';
import type { GitAction } from './GitHubDialogs';
import { GitHubMark } from './BrandMarks';
import { GitHubTree } from './GitHubTree';
import {
  gitAccount,
  gitProject as t,
  gitSync,
  gitTree,
} from './messages.en-US';
import './githubProject.css';

type Props = {
  workspace: GitHubWorkspace;
  sync: GitHubSync;
  docs: readonly PageDocument[];
  active?: PageDocument;
  go: (action: GitAction) => void;
  add: (draft: PageDocument) => void;
  resume: (id: string) => void;
};

export function GitHubProject({
  workspace,
  sync,
  docs,
  active,
  go,
  add,
  resume,
}: Props) {
  const { repo, branch, source, login, published } = workspace;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState<string>();
  const [listing, setListing] = useState(!sync.paths);
  const read = useRef<AbortController>(undefined);
  const index = useRef<AbortController>(undefined);
  const selected =
    active && belongsTo(active, workspace)
      ? active.githubTarget?.path
      : undefined;
  const local = docs.filter((doc) => belongsTo(doc, workspace));
  const dirty = new Set(
    local.flatMap((doc) =>
      doc.githubDirty && doc.githubTarget ? [doc.githubTarget.path] : []
    )
  );
  // A keystroke changes the document array, but not the repository index.
  const paths = sync.paths;
  const indexed = useMemo(() => new Set(paths), [paths]);
  const localPaths = local
    .flatMap((doc) => {
      const path = doc.githubTarget?.path;
      return path && !indexed.has(path) ? [path] : [];
    })
    .join('\n');
  const files = useMemo(() => {
    if (!localPaths) return paths ?? [];
    return [...(paths ?? []), ...localPaths.split('\n')];
  }, [paths, localPaths]);

  function loadPaths() {
    index.current?.abort();
    const controller = new AbortController();
    index.current = controller;
    const { signal } = controller;
    void projectFiles(workspace, signal)
      .then(
        (paths) => {
          if (!signal.aborted) sync.setPaths(paths);
        },
        (reason: unknown) => {
          if (!signal.aborted) setError(userMessage(reason, syncErrors.failed));
        }
      )
      .finally(() => {
        if (!signal.aborted) setListing(false);
      });
  }
  function refresh() {
    setListing(true);
    setError('');
    loadPaths();
  }
  const initial = useEffectEvent(loadPaths);
  useEffect(() => {
    if (!paths) initial();
  }, [paths]);
  useEffect(() => {
    return () => {
      index.current?.abort();
      read.current?.abort();
    };
  }, []);

  function open(path: string) {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    const { signal } = controller;
    setLoading(path);
    setError('');
    void projectFile(workspace, docs, path, signal)
      .then((result) => {
        if (signal.aborted) return;
        if (result.kind === 'resume') resume(result.id);
        else add(result.doc);
      })
      .catch((reason: unknown) => {
        if (!signal.aborted) setError(userMessage(reason, syncErrors.failed));
      })
      .finally(() => {
        if (!signal.aborted) setLoading(undefined);
      });
  }
  function fresh() {
    try {
      sync.select(importProject(login, source, true));
    } catch (reason) {
      setError(userMessage(reason, syncErrors.storage));
    }
  }

  const busy = sync.pushing || !!loading;
  return (
    <section className='github-project' aria-label={repo}>
      <div className='project-row'>
        <button type='button' onClick={() => sync.setShowProject(false)}>
          <ArrowLeft size={16} />
          {t.back}
        </button>
        <button
          type='button'
          aria-label={t.switch}
          title={t.switch}
          disabled={busy}
          onClick={() => go('import')}
        >
          <ArrowLeftRight size={14} />
        </button>
      </div>
      <div className='project-repo'>
        <GitHubMark />
        <div>
          <div title={repo} className='ellipsis'>
            {repo.split('/')[0]}
          </div>
          <strong title={repo} className='ellipsis'>
            {repo.split('/')[1]}
          </strong>
        </div>
      </div>
      <div className='project-ref' title={branch}>
        <GitBranch size={14} />
        <span className='ellipsis'>
          {formatMessage(t.target, { base: source.branch })}
        </span>
      </div>
      <div className='project-row project-files'>
        <span>
          {listing ? (
            <Loading>{t.loading}</Loading>
          ) : (
            countMessage(files.length, t.files)
          )}
        </span>
        <button
          type='button'
          title={t.refresh}
          aria-label={t.refresh}
          disabled={listing || busy}
          onClick={refresh}
        >
          <RefreshCw size={14} />
        </button>
        <button
          type='button'
          title={gitSync.new}
          aria-label={gitSync.new}
          disabled={busy}
          onClick={() => go('new')}
        >
          <FilePlus2 size={16} />
        </button>
      </div>
      {files.length ? (
        <GitHubTree
          files={files}
          active={selected}
          dirty={dirty}
          open={open}
          loading={loading}
        />
      ) : (
        <div className='project-empty'>
          {!listing && !error && gitAccount.noFiles}
        </div>
      )}
      {(loading || error || sync.error) && (
        <output className='project-feedback'>
          {loading ? <Loading>{gitTree.loading}</Loading> : error || sync.error}
        </output>
      )}
      <div className='project-actions'>
        <div className='project-ref' title={branch}>
          <GitBranch size={14} />
          <span className='ellipsis'>{branch.slice(login.length + 1)}</span>
        </div>
        {published ? (
          <a
            href={'https://github.com/' + repo + '/pull/' + published}
            target='_blank'
            rel='noreferrer'
          >
            <GitPullRequest size={16} />
            {formatMessage(t.view, { number: String(published) })}
            <ArrowUpRight size={14} />
          </a>
        ) : (
          <button
            type='button'
            disabled={busy || (!dirty.size && !!workspace.base)}
            onClick={() => go('publish')}
          >
            <GitPullRequest size={16} />
            {t.publish}
          </button>
        )}
        <button
          type='button'
          aria-label={gitSync.review}
          disabled={busy || !dirty.size}
          onClick={() => go('review')}
        >
          <CloudUpload size={16} />
          {gitSync.review}
          {dirty.size > 0 && (
            <small title={countMessage(dirty.size, t.changed)}>
              {dirty.size}
            </small>
          )}
        </button>
        {(published || (error && !listing && !paths)) && (
          <button
            type='button'
            disabled={busy || !!dirty.size}
            title={formatMessage(t.freshHelp, { base: source.branch })}
            onClick={fresh}
          >
            <GitBranchPlus size={16} />
            {t.fresh}
          </button>
        )}
      </div>
    </section>
  );
}

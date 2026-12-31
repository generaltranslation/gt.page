import { attachTarget, checkedPull } from '../library/githubTargets';
import { useEffect, useState } from 'react';
import { Loading, Modal } from '../editor/Surfaces';
import { formatMessage, userMessage, UserError } from '../editor/locale';
import { makeDocument, readMarkdownFile } from '../library/documents';
import { githubRequest, GitHubAccountError } from '../library/githubAccount';
import { editsFor, type GitHubEdit } from '../library/githubSync';
import {
  belongsTo,
  newPath,
  syncErrors,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import type { PageDocument } from '../library/storage';
import { GitHubPush } from './GitHubPush';
import { GitHubPull } from './GitHubPull';
import { gitSync as t, gitAccount, gitSettings } from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

type Props = {
  workspace: GitHubWorkspace;
  close: () => void;
};

export function NewGitHubFile({
  workspace,
  close,
  docs,
  copy,
  add,
}: Props & {
  docs: readonly PageDocument[];
  copy?: PageDocument;
  add: (doc: PageDocument) => void;
}) {
  const [value, setValue] = useState(() =>
    copy?.title
      ? copy.title.replaceAll('/', '-') +
        (copy.importFormat === 'mdx' ? '.mdx' : '.md')
      : ''
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { repo, branch, base, interval } = workspace;
  async function create() {
    setBusy(true);
    setError('');
    try {
      const path = newPath(value);
      if (
        docs.some(
          (d) => belongsTo(d, workspace) && d.githubTarget?.path === path
        )
      )
        throw new UserError(syncErrors.duplicate);
      try {
        await githubRequest({
          action: 'read',
          repo,
          branch: base ?? branch,
          path,
        });
        throw new UserError(syncErrors.duplicate);
      } catch (reason) {
        if (!(
          reason instanceof GitHubAccountError && reason.code === 'missing'
        ))
          throw reason;
      }
      const name = path
        .split('/')
        .at(-1)!
        .replace(/\.[^.]+$/, '');
      const draft = makeDocument(name, copy?.content);
      draft.importFormat = /\.mdx$/i.test(path) ? 'mdx' : 'md';
      add({ ...attachTarget(draft, workspace, path), githubDirty: true });
      close();
    } catch (reason) {
      const message = userMessage(reason, syncErrors.failed);
      setInvalid(
        message === syncErrors.duplicate || message === syncErrors.path
      );
      setError(message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={copy ? t.copy : t.new}
      size='medium'
      command={busy ? <Loading>{t.checking}</Loading> : t.create}
      labels={[t.checking, t.create]}
      error={error}
      invalid={invalid}
      busy={busy}
      disabled={!value.trim()}
      onSubmit={() => void create()}
      onClose={close}
    >
      <div className='github-target'>
        <strong>{repo}</strong>
        <span>{branch}</span>
      </div>
      <p>
        {interval
          ? formatMessage(t.automatic, {
              interval: gitSettings.intervals[interval],
            })
          : t.manualHelp}
      </p>
      <label>
        {t.path}
        <input
          autoComplete='off'
          value={value}
          placeholder={t.placeholder}
          disabled={busy}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
            setInvalid(false);
          }}
        />
      </label>
    </Modal>
  );
}

export function GitHubRefresh({
  workspace,
  close,
  path,
  replace,
}: Props & {
  path: string;
  replace: (content: PageDocument['content'], text: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useUnloadGuard(busy);
  async function submit() {
    setBusy(true);
    try {
      const { repo, branch, base, pull } = workspace;
      if (pull) await checkedPull(workspace);
      const { text } = await githubRequest({
        action: 'read',
        repo,
        branch: base ?? branch,
        path,
      });
      const latest = await readMarkdownFile(path, text.replace(/^\uFEFF/, ''));
      await replace(latest.content, text);
    } catch (reason) {
      setError(userMessage(reason, syncErrors.failed));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t.refresh}
      command={t.refreshAction}
      size='medium'
      error={error}
      onSubmit={() => void submit()}
      onClose={close}
      busy={busy}
    >
      <p>{t.refreshDetail}</p>
      <div className='github-target'>
        <strong>{workspace.repo}</strong>
        <span>{workspace.base ?? workspace.branch}</span>
        <div>{path}</div>
      </div>
    </Modal>
  );
}

export function GitHubReview({
  workspace,
  close,
  docs,
  submit,
  created,
}: Props & {
  docs: readonly PageDocument[];
  created?: (number: number) => void;
  submit: (changes: readonly GitHubEdit[], message: string) => Promise<string>;
}) {
  // Keep a single snapshot through review, commit and acknowledgement.
  const [snapshot] = useState({ workspace, docs });
  const [edits, setEdits] = useState<GitHubEdit[]>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void editsFor(snapshot.workspace, snapshot.docs).then(
      (result) => {
        if (!cancelled) setEdits(result);
      },
      (reason: unknown) => {
        if (!cancelled) setError(userMessage(reason, syncErrors.failed));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [snapshot, attempt]);
  if (error)
    return (
      <Modal
        title={t.review}
        command={gitAccount.retry}
        error={error}
        onClose={close}
        onSubmit={() => {
          setError('');
          retry(attempt + 1);
        }}
      >
        <p>{workspace.branch}</p>
      </Modal>
    );
  if (!edits)
    return (
      <output className='warning'>
        <Loading>{t.preparing}</Loading>{' '}
        <button type='button' onClick={close}>
          {gitAccount.cancel}
        </button>
      </output>
    );
  if (created)
    return (
      <GitHubPull
        workspace={snapshot.workspace}
        changes={edits}
        submit={submit}
        created={created}
        close={close}
      />
    );
  return (
    <GitHubPush
      workspace={snapshot.workspace}
      changes={edits}
      submit={(message) => submit(edits, message)}
      close={close}
    />
  );
}

export function GitHubFiles({
  action,
  workspace,
  close,
  doc,
  docs,
  add,
  openLatest,
  submit,
  created,
}: Props & {
  action: 'new' | 'copy' | 'refresh' | 'review' | 'publish';
  created: (number: number) => void;
  docs: readonly PageDocument[];
  doc: PageDocument;
  add: (doc: PageDocument) => void;
  openLatest: (content: PageDocument['content'], text: string) => Promise<void>;
  submit: (changes: readonly GitHubEdit[], message: string) => Promise<string>;
}) {
  if (action === 'review' || action === 'publish')
    return (
      <GitHubReview
        workspace={workspace}
        close={close}
        docs={docs}
        submit={submit}
        created={action === 'publish' ? created : undefined}
      />
    );
  if (action === 'refresh' && doc.githubTarget)
    return (
      <GitHubRefresh
        workspace={workspace}
        close={close}
        path={doc.githubTarget.path}
        replace={openLatest}
      />
    );
  return (
    <NewGitHubFile
      workspace={workspace}
      close={close}
      docs={docs}
      copy={action === 'copy' ? doc : undefined}
      add={add}
    />
  );
}

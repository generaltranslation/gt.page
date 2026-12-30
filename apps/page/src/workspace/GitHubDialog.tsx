import { useEffect, useRef, useState } from 'react';
import { Check, GitBranch, X } from 'lucide-react';
import { Modal } from '../editor/Surfaces';
import { githubAuthErrors, githubCommitErrors } from '../library/errors';
import { workspaceErrors } from './errors';
import { formatMessage, UserError, userMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { readMarkdownFile } from '../library/documents';
import type { GitHubAccess } from '../library/githubAuth';
import type { GitHubFile } from '../library/github';
import type { Integrations } from '../library/integrations';
import { reviewGitHubFile, type GitHubReview } from '../library/githubReview';
import type { PageDocument } from '../library/storage';
import { GitHubMark } from './BrandMarks';
import { dialog, git, workspace } from './messages.en-US';

type Props = {
  doc: PageDocument;
  file: GitHubFile;
  integration: Integrations['github'];
  close: () => void;
  committed: (text: string) => void;
  openLatest: (content: PageDocument['content'], text: string) => Promise<void>;
};

function Heading({
  close,
  busy,
  title = workspace.commitGithub,
}: {
  close: () => void;
  busy?: boolean;
  title?: string;
}) {
  return (
    <div className='row-between'>
      <h2>{title}</h2>
      <button
        type='button'
        disabled={busy}
        onClick={close}
        aria-label={dialog.close}
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function GitHubConnect({
  url,
  access = 'public',
  opening,
  integration,
  onConnected,
  close,
}: Pick<Props, 'integration' | 'close'> & {
  url: string;
  access?: GitHubAccess;
  opening?: string;
  onConnected: () => void;
}) {
  const title = opening ? git.open : workspace.commitGithub;
  const [configured, setConfigured] = useState<boolean>();
  const [manual, setManual] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    void integration
      .configured(controller.signal)
      .then(setConfigured, () => setConfigured(false));
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [integration]);
  const [, owner, name] = new URL(url).pathname.split('/');
  const repo = owner + '/' + name;
  const tokenUrl =
    'https://github.com/settings/personal-access-tokens/new?' +
    new URLSearchParams({
      name: 'gt.page',
      target_name: owner!,
      contents: 'write',
      expires_in: '7',
    });
  const tokenMode = manual || configured === false;
  async function submit() {
    if (busy || configured === undefined) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setBusy(true);
    setError('');
    try {
      await integration.connect({
        signal,
        access,
        token: tokenMode ? field.current!.value.trim() : undefined,
      });
      if (!signal.aborted) onConnected();
    } catch (e) {
      if (!signal.aborted) {
        setError(userMessage(e, githubAuthErrors.failed));
        setBusy(false);
      }
    }
  }
  return (
    <Modal
      key={String(tokenMode) + String(configured)}
      label={title}
      onClose={close}
      onSubmit={() => void submit()}
    >
      <div className='dialog-content github-dialog'>
        <Heading close={close} title={title} />
        {opening && (
          <p>
            {opening}{' '}
            <a href={url} target='_blank' rel='noreferrer'>
              {workspace.viewOriginal}
            </a>
          </p>
        )}
        {tokenMode ? (
          <>
            <p>
              <a href={tokenUrl} target='_blank' rel='noreferrer'>
                {git.createToken}
              </a>
              .{' '}
              {formatMessage(opening ? git.readTokenHelp : git.tokenHelp, {
                repo,
              })}
            </p>
            <label>
              {git.token}
              <input
                type='password'
                ref={field}
                autoComplete='off'
                spellCheck={false}
                required
                disabled={busy}
              />
            </label>
          </>
        ) : (
          <p>
            {formatMessage(
              access === 'private' ? git.privateAccess : git.connectHelp,
              { repo }
            )}
          </p>
        )}
        {opening && <p>{git.privateDraft}</p>}
        {error && (
          <p className='danger' role='alert'>
            {error}
          </p>
        )}
        <div className='dialog-actions'>
          {opening && (
            <button type='button' onClick={close}>
              {editor.cancel}
            </button>
          )}
          {configured && (
            <button
              type='button'
              disabled={busy}
              onClick={() => {
                setManual(!manual);
                setError('');
              }}
            >
              {manual ? git.signIn : git.useToken}
            </button>
          )}
          <button
            type='submit'
            className='dark-button'
            disabled={busy || configured === undefined}
          >
            <GitHubMark />
            {busy
              ? git.connecting
              : tokenMode
                ? opening
                  ? git.openFile
                  : git.review
                : git.signIn}
          </button>
        </div>
      </div>
    </Modal>
  );
}

const prefix = { added: '+ ', removed: '− ', same: '  ', gap: '  ' };

export function CommitForm({
  review,
  name,
  login,
  busy,
  error,
  close,
  disconnect,
  submit,
}: {
  review?: GitHubReview;
  name: string;
  login: string;
  busy: boolean;
  error: string;
  close: () => void;
  disconnect: () => void;
  submit: (message: string) => void;
}) {
  const [message, setMessage] = useState(() =>
    formatMessage(git.update, { name })
  );
  const [checked, setChecked] = useState(false);
  const changes = review?.kind === 'changes';
  const command = error
    ? git.retry
    : changes
      ? git.submit
      : review?.kind === 'conflict'
        ? git.latest
        : git.done;
  const ready =
    !busy &&
    (!!error || !!review) &&
    (!changes ||
      !!error ||
      (message.trim() && (!review.unverified || checked)));
  function confirm() {
    if (ready) submit(message.trim());
  }
  return (
    <Modal
      key={error ? 'error' : review?.kind}
      label={workspace.commitGithub}
      onClose={() => {
        if (!busy) close();
      }}
      onSubmit={confirm}
    >
      <div className='dialog-content github-dialog'>
        <Heading close={close} busy={busy} />
        <div className='github-account'>
          {formatMessage(git.account, { login })}
          <button type='button' disabled={busy} onClick={disconnect}>
            {git.disconnect}
          </button>
        </div>
        {review && (
          <div className='github-target'>
            <strong>{review.target.repo}</strong>
            <span>
              <GitBranch size={14} />
              {review.target.branch}
            </span>
            <div>{review.target.path}</div>
          </div>
        )}
        {error ? (
          <p className='danger' role='alert'>
            {error}
          </p>
        ) : !review ? (
          <output>{git.checking}</output>
        ) : changes ? (
          <>
            <pre className='github-diff' aria-label={git.diff}>
              {review.lines.map(({ kind, text }, index) => (
                <span key={index} data-line={kind}>
                  {prefix[kind]}
                  {text}
                </span>
              ))}
            </pre>
            <details>
              <summary>{git.fullText}</summary>
              <pre>{review.text}</pre>
            </details>
            <label>
              {git.message}
              <input
                required
                disabled={busy}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            {review.unverified && (
              <label className='github-confirm'>
                <input
                  type='checkbox'
                  required
                  checked={checked}
                  disabled={busy}
                  onChange={(e) => setChecked(e.target.checked)}
                />
                {git.previous}
              </label>
            )}
          </>
        ) : (
          <p>{review.kind === 'current' ? git.noChanges : git.changed}</p>
        )}
        <div className='dialog-actions'>
          {review?.kind !== 'current' && (
            <button type='button' disabled={busy} onClick={close}>
              {editor.cancel}
            </button>
          )}
          {(review || error) && (
            <button type='submit' className='dark-button' disabled={!ready}>
              {busy && changes ? git.submitting : command}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function GitHubDialog(props: Props) {
  const { doc, file, close, integration, committed, openLatest } = props;
  const [login, setLogin] = useState(integration.loginFor(doc.githubAccess));
  const [review, setReview] = useState<GitHubReview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const [link, setLink] = useState('');
  useEffect(() => {
    if (!login || link) return;
    const controller = new AbortController();
    const { signal } = controller;
    void integration
      .target(file.url, signal)
      .then((target) =>
        reviewGitHubFile(doc, target).catch(() => {
          throw new UserError(workspaceErrors.githubFile);
        })
      )
      .then(
        (next) => {
          if (!signal.aborted) setReview(next);
        },
        (e: unknown) => {
          if (!signal.aborted)
            setError(userMessage(e, githubCommitErrors.unavailable));
        }
      );
    return () => controller.abort();
  }, [doc, file.url, integration, login, attempt, link]);
  function clear() {
    setReview(undefined);
    setError('');
  }
  async function submit(message: string) {
    if (busy || !login) return;
    if (error) {
      clear();
      retry(attempt + 1);
      return;
    }
    if (!review) return;
    const { target } = review;
    if (review.kind === 'current') {
      if (doc.githubSource !== target.text) committed(target.text);
      close();
      return;
    }
    setBusy(true);
    try {
      if (review.kind === 'conflict') {
        const next = await readMarkdownFile(
          file.name,
          target.text.replace(/^\uFEFF/, '')
        );
        await openLatest(next.content, target.text);
        return;
      }
      const url = await integration.save({
        target,
        text: review.text,
        message,
        signal: new AbortController().signal,
      });
      setLink(url);
      committed(review.text);
    } catch (e) {
      setError(
        userMessage(
          e,
          review.kind === 'conflict'
            ? workspaceErrors.githubFile
            : githubCommitErrors.unconfirmed
        )
      );
      setBusy(false);
    }
  }
  if (!login)
    return (
      <GitHubConnect
        url={file.url}
        integration={integration}
        access={doc.githubAccess}
        close={close}
        onConnected={() => setLogin(integration.login)}
      />
    );
  if (link)
    return (
      <Modal label={git.success} onClose={close} onSubmit={close}>
        <div className='dialog-content github-dialog'>
          <div className='row-between'>
            <h2>
              <Check size={18} /> {git.success}
            </h2>
          </div>
          <div className='dialog-actions'>
            <a href={link} target='_blank' rel='noreferrer'>
              {git.viewCommit}
            </a>
            <button type='submit' className='dark-button'>
              {git.done}
            </button>
          </div>
        </div>
      </Modal>
    );
  return (
    <CommitForm
      review={review}
      login={login}
      name={file.name}
      busy={busy}
      error={error}
      close={close}
      disconnect={() => {
        clear();
        integration.disconnect();
        setLogin(undefined);
      }}
      submit={(message) => void submit(message)}
    />
  );
}

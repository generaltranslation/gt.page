import { useEffect, useRef, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { Modal } from '../editor/Surfaces';
import { githubAuthErrors, githubCommitErrors } from '../library/errors';
import { workspaceErrors } from './errors';
import { formatMessage, UserError, userMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { readMarkdownFile } from '../library/documents';
import type { GitHubAccess } from '../library/githubAuth';
import { GitHubAccessError, type GitHubFile } from '../library/github';
import type { Integrations } from '../library/integrations';
import { reviewGitHubFile, type GitHubReview } from '../library/githubReview';
import type { PageDocument } from '../library/storage';
import { GitHubMark } from './BrandMarks';
import { ExternalLink } from './ExternalLink';
import { git, workspace } from './messages.en-US';

// Offer a token when the server doesn't say whether sign-in is available.
const configureLimit = 5000;

type Props = {
  doc: PageDocument;
  file: GitHubFile;
  integration: Integrations['github'];
  close: () => void;
  committed: (text: string) => void;
  openLatest: (content: PageDocument['content'], text: string) => Promise<void>;
};

function mark(label: string) {
  return (
    <>
      <GitHubMark />
      {label}
    </>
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
  const [configured, setConfigured] = useState<boolean>();
  const [manual, setManual] = useState(false);
  const [error, setError] = useState('');
  const [rejected, setRejected] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    if (manual) field.current?.focus();
  }, [manual]);
  useEffect(() => {
    const controller = new AbortController();
    void integration
      .configured(
        AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(configureLimit),
        ])
      )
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
        const refused =
          tokenMode && e instanceof GitHubAccessError && e.status === 401;
        setRejected(refused);
        setError(
          refused
            ? githubAuthErrors.token
            : userMessage(e, githubAuthErrors.failed)
        );
        setBusy(false);
      }
    }
  }
  return (
    <Modal
      title={opening ? git.connectOpen : git.connectCommit}
      loading={configured === undefined}
      command={mark(
        busy
          ? git.connecting
          : tokenMode
            ? opening
              ? git.openFile
              : git.review
            : git.signIn
      )}
      labels={[git.signIn, git.connecting].map(mark)}
      size='medium'
      className='github-dialog'
      error={error}
      invalid={rejected}
      disabled={busy || configured === undefined}
      onClose={close}
      onSubmit={() => void submit()}
    >
      {opening && (
        <>
          <p>{opening}</p>
          <ExternalLink href={url}>{workspace.viewGithub}</ExternalLink>
        </>
      )}
      <p>
        {formatMessage(
          tokenMode
            ? opening
              ? git.readTokenHelp
              : git.tokenHelp
            : access === 'private'
              ? git.privateAccess
              : git.connectHelp,
          { repo }
        )}
        {opening && ' ' + git.privateDraft}
      </p>
      {tokenMode && (
        <ExternalLink href={tokenUrl}>{git.createToken}</ExternalLink>
      )}
      {configured && (
        <button
          type='button'
          className='link-button'
          disabled={busy}
          onClick={() => {
            setManual(!manual);
            setError('');
          }}
        >
          {manual ? git.useSignIn : git.useToken}
        </button>
      )}
      {tokenMode && (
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
      )}
    </Modal>
  );
}

const prefix = { added: '+ ', removed: '− ', same: '  ', gap: '  ' };

export function CommitForm({
  review,
  name,
  login,
  busy,
  checking,
  error,
  close,
  disconnect,
  submit,
}: {
  review?: GitHubReview;
  name: string;
  login: string;
  busy: boolean;
  checking?: boolean;
  error: string;
  close: () => void;
  disconnect: () => void;
  submit: (message: string) => void;
}) {
  const initial = formatMessage(git.update, { name });
  const [message, setMessage] = useState(initial);
  const [checked, setChecked] = useState(false);
  const changes = review?.kind === 'changes';
  // A failed commit keeps the review on screen while it is checked again.
  const command = error
    ? git.retry
    : changes
      ? git.submit
      : review?.kind === 'conflict'
        ? git.latest
        : git.done;
  const ready =
    !busy &&
    !checking &&
    (!!error || !!review) &&
    (!changes ||
      !!error ||
      (message.trim() && (!review.unverified || checked)));
  function confirm() {
    if (ready) submit(message.trim());
  }
  return (
    <Modal
      key={review?.kind}
      title={formatMessage(
        review?.kind === 'current'
          ? git.currentTitle
          : review?.kind === 'conflict'
            ? git.changedTitle
            : git.commitTitle,
        { name }
      )}
      command={busy && changes && !error ? git.submitting : command}
      dismiss={review?.kind === 'current' && !error ? null : editor.cancel}
      size={changes ? 'large' : 'medium'}
      className='github-dialog'
      error={error}
      disabled={!ready}
      dirty={changes && (message !== initial || checked)}
      busy={busy}
      onClose={close}
      onSubmit={confirm}
    >
      {review && !changes && (
        <p>
          {formatMessage(
            review.kind === 'current' ? git.noChanges : git.changed,
            { name }
          )}
        </p>
      )}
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
      {changes && (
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
              autoComplete='off'
              required
              disabled={busy || !!error}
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
                disabled={busy || !!error}
                onChange={(e) => setChecked(e.target.checked)}
              />
              {git.previous}
            </label>
          )}
        </>
      )}
    </Modal>
  );
}

export function GitHubDialog(props: Props) {
  const { doc, file, close, integration, committed, openLatest } = props;
  const [login, setLogin] = useState(integration.loginFor(doc.githubAccess));
  const [review, setReview] = useState<GitHubReview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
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
          if (signal.aborted) return;
          setReview(next);
          setError('');
          setChecking(false);
        },
        (e: unknown) => {
          if (signal.aborted) return;
          setError(userMessage(e, githubCommitErrors.unavailable));
          setChecking(false);
        }
      );
    return () => controller.abort();
  }, [doc, file.url, integration, login, attempt, link]);
  function clear() {
    setReview(undefined);
    setError('');
    setChecking(true);
  }
  async function submit(message: string) {
    if (busy || !login) return;
    if (error) {
      // Leave the last result in place until there is a new one.
      setChecking(true);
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
      <Modal
        title={git.success}
        command={git.done}
        dismiss={null}
        onClose={close}
        onSubmit={close}
      >
        {review && (
          <p>
            {formatMessage(git.committed, {
              name: file.name,
              branch: review.target.branch,
              repo: review.target.repo,
            })}
          </p>
        )}
        <ExternalLink href={link}>{git.viewCommit}</ExternalLink>
      </Modal>
    );
  // Open at the size of the result. Until then, a notice says what is happening.
  if (!review && !error)
    return (
      <output className='warning'>
        {git.checking}{' '}
        <button type='button' onClick={close}>
          {editor.cancel}
        </button>
      </output>
    );
  return (
    <CommitForm
      checking={checking}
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

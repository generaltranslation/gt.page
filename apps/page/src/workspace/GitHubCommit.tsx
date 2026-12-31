import { useEffect, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { Loading, Modal } from '../editor/Surfaces';
import { formatErrors, formatMessage, userMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { readMarkdownFile } from '../library/documents';
import { githubRequest, readGitHubTarget } from '../library/githubAccount';
import { reviewGitHubFile, type GitHubReview } from '../library/githubReview';
import type { PageDocument } from '../library/storage';
import { ExternalLink } from './ExternalLink';
import { githubCommit as git, githubReviewErrors } from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

const problems = formatErrors(githubReviewErrors);
const prefix = { added: '+ ', removed: '− ', same: '  ', gap: '  ' };

export function CommitForm({
  review,
  login,
  busy,
  error,
  close,
  submit,
}: {
  review?: GitHubReview;
  login: string;
  busy: boolean;
  error: string;
  close: () => void;
  submit: (message: string) => void;
}) {
  const name = review?.target.path.split('/').at(-1) ?? '';
  const initial = formatMessage(git.update, { name });
  const [message, setMessage] = useState(initial);
  // Acknowledgement covers only the version that was actually reviewed.
  const [accepted, accept] = useState<string>();
  const checked = accepted === review?.target.sha;
  const changes = review?.kind === 'changes';
  const action = changes
    ? git.submit
    : review?.kind === 'conflict'
      ? git.latest
      : git.done;
  const ready =
    !!error ||
    (!!review &&
      (!changes || (!!message.trim() && (!review.unverified || checked))));
  return (
    <Modal
      title={formatMessage(
        !review
          ? git.review
          : review.kind === 'current'
            ? git.currentTitle
            : review.kind === 'conflict'
              ? git.changedTitle
              : git.title,
        { name }
      )}
      command={
        error ? (
          git.retry
        ) : busy && changes ? (
          <Loading>{git.submitting}</Loading>
        ) : (
          action
        )
      }
      labels={
        changes ? [git.submit, git.submitting, git.retry] : [action, git.retry]
      }
      dismiss={review?.kind === 'current' && !error ? null : editor.cancel}
      size={changes ? 'large' : 'medium'}
      className='github-review'
      error={error}
      disabled={!ready}
      destructive={changes}
      dirty={changes && message !== initial}
      busy={busy}
      onClose={close}
      onSubmit={() => {
        if (ready) submit(message.trim());
      }}
    >
      {review && !changes && (
        <p>
          {formatMessage(
            review.kind === 'current' ? git.noChanges : git.changed,
            { name }
          )}
        </p>
      )}
      <p>{formatMessage(git.account, { login })}</p>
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
              maxLength={1000}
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
                onChange={(e) =>
                  accept(e.target.checked ? review.target.sha : undefined)
                }
              />
              {git.previous}
            </label>
          )}
        </>
      )}
    </Modal>
  );
}

export function GitHubCommit({
  doc,
  login,
  close,
  committed,
  openLatest,
}: {
  doc: PageDocument;
  login: string;
  close: () => void;
  committed: (text: string) => void;
  openLatest: (content: PageDocument['content'], text: string) => Promise<void>;
}) {
  const [review, setReview] = useState<GitHubReview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [attempt, retry] = useState(0);
  const [link, setLink] = useState('');
  useUnloadGuard(busy && !!review && !error && !link);
  useEffect(() => {
    if (link) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readGitHubTarget(doc.githubUrl ?? '', signal)
      .then((target) => reviewGitHubFile(doc, target))
      .then(
        (next) => {
          if (signal.aborted) return;
          setReview(next);
          setError('');
          setBusy(false);
        },
        (e: unknown) => {
          if (signal.aborted) return;
          setError(userMessage(e, problems.read));
          setBusy(false);
        }
      );
    return () => controller.abort();
  }, [doc, attempt, link]);

  async function submit(message: string) {
    if (busy) return;
    // A failed write may have reached GitHub. Read again and require
    // a fresh confirmation instead of automatically replaying a commit.
    if (error) {
      setBusy(true);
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
          target.path,
          target.text.replace(/^\uFEFF/, '')
        );
        await openLatest(next.content, target.text);
        return;
      }
      const { repo, branch, path, sha } = target;
      const result = await githubRequest({
        action: 'commit',
        repo,
        branch,
        path,
        sha,
        message,
        text: review.text,
      });
      setLink('https://github.com/' + repo + '/commit/' + result.commit);
      committed(review.text);
    } catch (e) {
      setError(
        userMessage(
          e,
          review.kind === 'conflict' ? problems.copy : problems.write
        )
      );
      setBusy(false);
    }
  }

  if (link && review)
    return (
      <Modal
        title={git.success}
        command={git.done}
        dismiss={null}
        onClose={close}
        onSubmit={close}
      >
        <p>
          {formatMessage(git.committed, {
            name: review.target.path.split('/').at(-1) ?? '',
            branch: review.target.branch,
            repo: review.target.repo,
          })}
        </p>
        <ExternalLink href={link}>{git.viewCommit}</ExternalLink>
      </Modal>
    );
  if (!review && !error)
    return (
      <output className='warning'>
        <Loading>{git.checking}</Loading>{' '}
        <button type='button' onClick={close}>
          {editor.cancel}
        </button>
      </output>
    );
  return (
    <CommitForm
      key={review?.kind}
      review={review}
      login={login}
      busy={busy}
      error={error}
      close={close}
      submit={(message) => void submit(message)}
    />
  );
}

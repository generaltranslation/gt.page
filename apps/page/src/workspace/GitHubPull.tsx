import { useState } from 'react';
import { GitBranch } from 'lucide-react';
import { Loading, Modal } from '../editor/Surfaces';
import {
  countMessage,
  formatError,
  formatMessage,
  userMessage,
} from '../editor/locale';
import { githubRequest } from '../library/githubAccount';
import {
  maxPullBody,
  maxPullTitle,
  validPullTitle,
  type GitHubResults,
} from '../library/githubProtocol';
import type { GitHubEdit } from '../library/githubSync';
import type { GitHubWorkspace } from '../library/githubWorkspace';
import { githubAccountErrors } from '../library/messages.en-US';
import { ExternalLink } from './ExternalLink';
import { FileChanges, initialMessage } from './GitHubPush';
import {
  githubCommit as git,
  githubPush as push,
  gitPull as t,
  gitSync,
  workspace as labels,
} from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

export function GitHubPull({
  workspace,
  changes,
  submit,
  created,
  close,
}: {
  workspace: GitHubWorkspace;
  changes: readonly GitHubEdit[];
  submit: (changes: readonly GitHubEdit[], message: string) => Promise<string>;
  created: (number: number) => void;
  close: () => void;
}) {
  const { login, repo, branch, source, base } = workspace;
  const suggestion = changes.length ? initialMessage(changes) : '';
  const initial = validPullTitle(suggestion)
    ? suggestion
    : formatMessage(t.update, { repo }).slice(0, maxPullTitle);
  const [title, setTitle] = useState(initial);
  const [body, setBody] = useState('');
  const [draft, setDraft] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pushed, setPushed] = useState(false);
  const [pull, setPull] = useState<GitHubResults['createPull']>();
  const [error, setError] = useState('');
  useUnloadGuard(busy);
  const needsPush = changes.length > 0 && !pushed;
  const ready =
    !busy && validPullTitle(title) && !pull && (!base || changes.length > 0);

  async function confirm() {
    if (!ready) return;
    setBusy(true);
    // Creating the PR may fail even after a successful commit. Keep the
    // reviewed snapshot open and retry just the unconfirmed step.
    let saved = pushed;
    try {
      if (needsPush) {
        await submit(changes, title.trim());
        saved = true;
        setPushed(true);
      }
      const result = await githubRequest({
        action: 'createPull',
        login,
        repo,
        branch,
        base: source.branch,
        title: title.trim(),
        body,
        draft,
      });
      created(result.number);
      setPull(result);
    } catch (reason) {
      const message = userMessage(
        reason,
        formatError(githubAccountErrors.unavailable)
      );
      setError(saved ? formatMessage(t.saved, { reason: message }) : message);
    } finally {
      setBusy(false);
    }
  }

  if (pull)
    return (
      <Modal
        title={formatMessage(gitSync.pull, { number: String(pull.number) })}
        command={git.done}
        dismiss={null}
        size='medium'
        onClose={close}
        onSubmit={close}
      >
        <p>{pull.title}</p>
        <ExternalLink href={pull.url}>{labels.viewGithub}</ExternalLink>
      </Modal>
    );

  if (!changes.length && base)
    return (
      <Modal
        title={t.create}
        command={git.done}
        dismiss={null}
        onClose={close}
        onSubmit={close}
      >
        <p>{t.empty}</p>
      </Modal>
    );

  const action = needsPush ? t.publish : t.create;
  const progress = needsPush ? push.submitting : t.creating;
  return (
    <Modal
      title={t.create}
      command={busy ? <Loading>{progress}</Loading> : action}
      labels={[t.publish, t.create, push.submitting, t.creating]}
      size={changes.length ? 'large' : 'medium'}
      className='github-review'
      error={error}
      disabled={!ready}
      destructive
      dirty={title !== initial || !!body || !draft}
      busy={busy}
      onClose={close}
      onSubmit={() => void confirm()}
    >
      <div className='github-target'>
        <strong>{repo}</strong>
        <span>
          <GitBranch size={14} aria-hidden='true' />
          {formatMessage(t.from, { branch })}
        </span>
        <span>{formatMessage(t.into, { branch: source.branch })}</span>
      </div>
      <p>
        {formatMessage(git.account, { login })}.{' '}
        {!source.private && t.public + ' '}
        {t.checks}
      </p>
      {!base && (
        <>
          <p>{t.previous}</p>
          <ExternalLink
            href={
              'https://github.com/' +
              repo +
              '/compare/' +
              encodeURIComponent(source.branch) +
              '...' +
              encodeURIComponent(branch)
            }
          >
            {t.compare}
          </ExternalLink>
        </>
      )}
      <label>
        {t.title}
        <input
          autoComplete='off'
          required
          maxLength={maxPullTitle}
          disabled={busy}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label>
        {t.description}
        <textarea
          autoComplete='off'
          rows={2}
          maxLength={maxPullBody}
          disabled={busy}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </label>
      <label className='github-confirm'>
        <input
          type='checkbox'
          checked={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.checked)}
        />
        {t.draft}
      </label>
      {!!changes.length && (
        <>
          <p>{countMessage(changes.length, t.files)}</p>
          <div className='github-push-files github-pull-files'>
            {changes.map((edit) => (
              <FileChanges key={edit.id} edit={edit} />
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

import { memo, useState } from 'react';
import { GitBranch } from 'lucide-react';
import { Loading, Modal } from '../editor/Surfaces';
import {
  countMessage,
  formatError,
  formatMessage,
  userMessage,
} from '../editor/locale';
import { githubDiff } from '../library/githubChanges';
import type { GitHubEdit } from '../library/githubSync';
import type { GitHubWorkspace } from '../library/githubWorkspace';
import { githubAccountErrors } from '../library/messages.en-US';
import { ExternalLink } from './ExternalLink';
import { githubCommit as git, githubPush as push } from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

const prefix = { added: '+ ', removed: '− ', same: '  ', gap: '  ' };

// The reviewed snapshot stays fixed while the writer edits the commit message.
export const FileChanges = memo(function FileChanges({
  edit,
}: {
  edit: GitHubEdit;
}) {
  const lines = githubDiff(edit.original ?? '', edit.text);
  return (
    <section>
      <h3>
        {edit.path}
        {edit.original === undefined && <small>{push.added}</small>}
      </h3>
      <pre className='github-diff' aria-label={git.diff}>
        {lines.length ? (
          lines.map(({ kind, text }, index) => (
            <span key={index} data-line={kind}>
              {prefix[kind]}
              {text}
            </span>
          ))
        ) : (
          <span>{push.empty}</span>
        )}
      </pre>
      <details>
        <summary>{git.fullText}</summary>
        <pre>{edit.text}</pre>
      </details>
    </section>
  );
});

export function initialMessage(changes: readonly GitHubEdit[]) {
  const first = changes[0];
  if (first && changes.length === 1)
    return formatMessage(first.original === undefined ? push.add : git.update, {
      name: first.path.split('/').at(-1) ?? first.path,
    });
  return formatMessage(push.update, { count: changes.length });
}

export function GitHubPush({
  workspace,
  changes,
  submit,
  close,
}: {
  workspace: GitHubWorkspace;
  changes: readonly GitHubEdit[];
  submit: (message: string) => Promise<string>;
  close: () => void;
}) {
  const { login, repo, branch, base, pull, published } = workspace;
  const initial = initialMessage(changes);
  const [message, setMessage] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // An empty SHA means GitHub already has the reviewed content.
  const [commit, setCommit] = useState<string>();
  useUnloadGuard(busy);
  const ready =
    !!message.trim() && !busy && commit === undefined && !!changes.length;
  async function confirm() {
    if (!ready) return;
    setBusy(true);
    try {
      setCommit(await submit(message.trim()));
    } catch (reason) {
      setError(
        userMessage(reason, formatError(githubAccountErrors.unavailable))
      );
    } finally {
      setBusy(false);
    }
  }

  const target = (
    <div className='github-target'>
      <strong>{repo}</strong>
      <span>
        <GitBranch size={14} aria-hidden='true' />
        {branch}
      </span>
    </div>
  );
  if (commit !== undefined || !changes.length)
    return (
      <Modal
        title={
          commit
            ? push.success
            : commit === ''
              ? push.synced
              : push.currentTitle
        }
        command={git.done}
        dismiss={null}
        size='medium'
        onClose={close}
        onSubmit={close}
      >
        {!commit && <p>{commit === '' ? push.matches : push.current}</p>}
        {target}
        {commit && (
          <ExternalLink
            href={'https://github.com/' + repo + '/commit/' + commit}
          >
            {git.viewCommit}
          </ExternalLink>
        )}
      </Modal>
    );

  return (
    <Modal
      title={git.review}
      command={busy ? <Loading>{push.submitting}</Loading> : push.submit}
      labels={[push.submit, push.submitting]}
      size='large'
      className='github-review'
      error={error}
      disabled={!ready}
      destructive
      dirty={message !== initial}
      busy={busy}
      onClose={close}
      onSubmit={() => void confirm()}
    >
      <p>
        {countMessage(changes.length, push.summary)}{' '}
        {formatMessage(git.account, { login })}
      </p>
      {target}
      {base && <p>{formatMessage(push.create, { base })}</p>}
      {(pull || published) && (
        <p>
          {formatMessage(pull ? push.pull : push.published, {
            repo: pull?.repo ?? repo,
            number: String(pull?.number ?? published),
          })}
        </p>
      )}
      <div className='github-push-files'>
        {changes.map((edit) => (
          <FileChanges key={edit.id} edit={edit} />
        ))}
      </div>
      <label>
        {git.message}
        <input
          autoComplete='off'
          required
          maxLength={1000}
          disabled={busy}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </label>
    </Modal>
  );
}

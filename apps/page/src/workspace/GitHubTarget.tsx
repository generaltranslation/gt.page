import { useState } from 'react';
import { Loading, Modal } from '../editor/Surfaces';
import { formatMessage, userMessage } from '../editor/locale';
import type { GitHubRepo } from '../library/githubProtocol';
import { lookupTarget, resumeTarget } from '../library/githubTargets';
import {
  syncErrors,
  type GitHubBinding,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import { gitSync as t } from './messages.en-US';

type Props = {
  login: string;
  save: (workspace: GitHubWorkspace) => void;
  close: () => void;
};

export function GitHubLookup({
  login,
  choose,
  save,
  close,
}: Props & { choose: (source: GitHubRepo) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    try {
      const target = await lookupTarget(login, text);
      if ('source' in target) save(target);
      else choose(target);
    } catch (reason) {
      setError(userMessage(reason, syncErrors.repo));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t.lookup}
      size='medium'
      command={busy ? <Loading>{t.checking}</Loading> : t.continue}
      labels={[t.checking, t.continue]}
      disabled={!text.trim()}
      error={error}
      invalid={error === syncErrors.repo}
      busy={busy}
      onClose={close}
      onSubmit={() => void submit()}
    >
      <p>{t.repoHint}</p>
      <input
        autoComplete='off'
        aria-label={t.repoField}
        placeholder={t.repoPlaceholder}
        value={text}
        disabled={busy}
        onChange={(e) => {
          setText(e.target.value);
          setError('');
        }}
      />
    </Modal>
  );
}

export function GitHubResume({
  login,
  target,
  save,
  close,
}: Props & { target: GitHubBinding }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    try {
      save(await resumeTarget(login, target));
    } catch (reason) {
      setError(userMessage(reason, syncErrors.target));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t.other}
      size='medium'
      command={t.resume}
      busy={busy}
      error={error}
      onClose={close}
      onSubmit={() => void submit()}
    >
      <p>{target.pull ? t.prHelp : t.resumeHelp}</p>
      <div className='github-target'>
        <strong>{target.repo}</strong>
        <span>{target.branch}</span>
        {target.pull && (
          <span>
            {formatMessage(t.pull, { number: String(target.pull.number) })}
          </span>
        )}
        <div>{target.path}</div>
      </div>
    </Modal>
  );
}

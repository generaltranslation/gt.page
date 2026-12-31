import { resolveWorkspace } from '../library/githubTargets';
import { useId, useState } from 'react';
import {
  FilePlus,
  FolderInput,
  FolderOpen,
  GitBranch,
  GitBranchPlus,
  GitPullRequest,
  GitPullRequestArrow,
  Settings,
} from 'lucide-react';
import { ChoiceList, Label, Loading, Modal } from '../editor/Surfaces';
import { formatErrors, formatMessage, userMessage } from '../editor/locale';
import { githubRequest } from '../library/githubAccount';
import {
  isWritingBranch,
  type GitHubRepo,
  type GitHubResults,
} from '../library/githubProtocol';
import {
  generatedBranch,
  syncErrors,
  type GitHubChoice,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import { githubAccountErrors } from '../library/messages.en-US';
import { GitHubMark } from './BrandMarks';
import {
  ConnectionAction,
  ConnectionLabel,
  disconnectAction,
} from './ConnectionActions';
import {
  gitAccount,
  gitProject,
  gitSettings as t,
  gitSync,
  workspace,
} from './messages.en-US';

const errors = formatErrors(githubAccountErrors);
const targets = [
  { value: 'new', label: t.new, icon: <GitBranchPlus size={16} /> },
  { value: 'existing', label: t.existing, icon: <GitBranch size={16} /> },
  { value: 'pull', label: t.pull, icon: <GitPullRequest size={16} /> },
] as const;
const intervals = ([0, 1, 5, 15] as const).map((minutes) => ({
  value: String(minutes),
  label: t.intervals[minutes],
  minutes,
}));

type Props = {
  login: string;
  source: GitHubRepo;
  current?: GitHubWorkspace;
  save: (workspace: GitHubWorkspace) => void;
  changeRepo: () => void;
  close: () => void;
};

type Branches = GitHubResults['branches'];

export function GitHubAccountSettings({
  login,
  current,
  go,
  open,
  disconnect,
  close,
}: {
  login: string;
  current?: GitHubWorkspace;
  go: (action: 'import' | 'settings' | 'new' | 'review') => void;
  open: () => void;
  disconnect: () => void;
  close: () => void;
}) {
  return (
    <Modal
      title={gitAccount.settings}
      titleIcon={<GitHubMark />}
      subtitle={'@' + login}
      dismiss={workspace.done}
      danger={disconnectAction(gitAccount.disconnect, disconnect)}
      onSubmit={open}
      onClose={close}
    >
      <div className='connection-actions'>
        <ConnectionAction
          icon={FolderOpen}
          label={current?.project ? gitProject.workspace : gitAccount.open}
        />
        {current && (
          <>
            <ConnectionAction
              icon={FilePlus}
              label={gitSync.new}
              onClick={() => go('new')}
            />
            <ConnectionAction
              icon={GitPullRequestArrow}
              label={gitSync.review}
              onClick={() => go('review')}
            />
          </>
        )}
        <ConnectionAction
          icon={FolderInput}
          label={gitProject.import}
          onClick={() => go('import')}
        />
      </div>
      {current && (
        <div className='connection-actions'>
          <ConnectionAction
            icon={Settings}
            label={gitSync.settings}
            details={[
              current.repo,
              current.pull
                ? formatMessage(gitSync.pull, {
                    number: String(current.pull.number),
                  })
                : isWritingBranch(login, current.branch)
                  ? current.branch.slice(login.length + 1)
                  : current.branch,
              current.interval
                ? formatMessage(gitSync.automatic, {
                    interval: t.intervals[current.interval],
                  })
                : gitSync.manual,
            ]}
            onClick={() => go('settings')}
          />
        </div>
      )}
    </Modal>
  );
}

export function GitHubSettings({
  login,
  source,
  current,
  save,
  changeRepo,
  close,
}: Props) {
  const existing = current?.pull || current?.base ? undefined : current;
  const initial = current?.pull ? 'pull' : existing ? 'existing' : 'new';
  const [kind, setKind] = useState<GitHubChoice['kind']>(initial);
  const [writing] = useState(() =>
    current?.base ? current.branch : generatedBranch(login)
  );
  const [branch, setBranch] = useState(existing?.branch ?? source.branch);
  const [pull, setPull] = useState(String(current?.pull?.number ?? ''));
  const [schedule, setSchedule] = useState<
    Record<'new' | 'existing', GitHubWorkspace['interval']>
  >({
    new: current?.base ? current.interval : 5,
    existing: existing?.interval ?? 0,
  });
  const [list, setList] = useState<Branches>();
  const [busy, setBusy] = useState<'browse' | 'save'>();
  const [error, setError] = useState('');
  const id = useId();
  const choice: GitHubChoice =
    kind === 'pull'
      ? { kind, value: pull.trim() }
      : {
          kind,
          branch: kind === 'new' ? writing : branch.trim(),
          interval: schedule[kind],
        };
  const disabled =
    choice.kind === 'pull'
      ? !choice.value ||
        choice.value.replace(/^#/, '') === String(current?.pull?.number ?? '')
      : !choice.branch ||
        (initial === choice.kind &&
          current?.branch === choice.branch &&
          current.interval === choice.interval);

  function selectBranch(value: string) {
    setError('');
    setBranch(value);
    // Never transfer an existing branch's automatic push schedule to another.
    if (value.trim() !== branch.trim())
      setSchedule({ ...schedule, existing: 0 });
  }

  async function run(action: 'browse' | 'save') {
    setBusy(action);
    setError('');
    try {
      if (action === 'browse') {
        setList(
          await githubRequest({
            action: 'branches',
            repo: source.name,
            page: 1,
          })
        );
      } else save(await resolveWorkspace(login, source, choice));
    } catch (reason) {
      setError(userMessage(reason, errors.unavailable));
    } finally {
      setBusy(undefined);
    }
  }

  if (list)
    return (
      <BranchList
        source={source}
        first={list}
        branch={branch}
        close={() => setList(undefined)}
        select={(value) => {
          selectBranch(value);
          setList(undefined);
        }}
      />
    );

  return (
    <Modal
      title={gitSync.settings}
      titleIcon={<GitHubMark />}
      subtitle={source.name}
      size='medium'
      command={busy === 'save' ? <Loading>{t.saving}</Loading> : t.save}
      labels={[t.save, t.saving]}
      disabled={disabled}
      busy={!!busy}
      error={error}
      invalid={
        error === syncErrors.pull ||
        error === errors.invalid ||
        error === errors.missing
      }
      onClose={close}
      onSubmit={() => {
        if (!disabled) void run('save');
      }}
    >
      <div className='connection-setting'>
        <ConnectionLabel
          label={t.target}
          command={t.change}
          disabled={!!busy}
          onClick={changeRepo}
        />
        <ChoiceList
          label={t.target}
          value={kind}
          options={targets}
          onChange={(value) => {
            const next = targets.find((target) => target.value === value);
            if (busy || !next) return;
            setError('');
            setKind(next.value);
          }}
        />
        {current && <p>{t.switch}</p>}
      </div>
      {choice.kind === 'pull' ? (
        <div className='connection-setting'>
          <label htmlFor={id}>{t.pullField}</label>
          {current?.pull && (
            <p className='ellipsis' title={current.pull.title}>
              {formatMessage(t.activePull, {
                number: String(current.pull.number),
                title: current.pull.title,
              })}
            </p>
          )}
          <p>{t.manual}</p>
          <input
            id={id}
            autoComplete='off'
            spellCheck={false}
            disabled={!!busy}
            value={pull}
            onChange={(event) => {
              setError('');
              setPull(event.target.value);
            }}
          />
        </div>
      ) : (
        <>
          {choice.kind === 'new' ? (
            <div className='connection-setting'>
              <h3>{t.branch}</h3>
              <code>{writing}</code>
              <p>
                {formatMessage(t.create, {
                  branch: current?.base ?? source.branch,
                })}
              </p>
            </div>
          ) : (
            <div className='connection-setting'>
              <ConnectionLabel
                label={t.branch}
                command={
                  <Label options={[t.loading, t.browse]}>
                    {busy === 'browse' ? (
                      <Loading>{t.loading}</Loading>
                    ) : (
                      t.browse
                    )}
                  </Label>
                }
                disabled={!!busy}
                onClick={() => void run('browse')}
              />
              <input
                aria-label={t.branch}
                autoComplete='off'
                spellCheck={false}
                disabled={!!busy}
                value={branch}
                onChange={(event) => selectBranch(event.target.value)}
              />
            </div>
          )}
          <div className='connection-setting github-schedule'>
            <h3>{t.push}</h3>
            <ChoiceList
              label={t.push}
              value={String(choice.interval)}
              options={intervals}
              onChange={(value) => {
                const option = intervals.find(
                  (interval) => interval.value === value
                );
                if (busy || !option) return;
                setError('');
                setSchedule({ ...schedule, [choice.kind]: option.minutes });
              }}
            />
            <p>{source.private ? t.checks : t.public}</p>
          </div>
        </>
      )}
    </Modal>
  );
}

type ListProps = {
  source: GitHubRepo;
  first: Branches;
  branch: string;
  select: (value: string) => void;
  close: () => void;
};

export function BranchList({
  source,
  first,
  branch,
  select,
  close,
}: ListProps) {
  const [list, setList] = useState(first);
  const [page, setPage] = useState(1);
  const [name, setName] = useState(branch);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError('');
    try {
      const next = await githubRequest({
        action: 'branches',
        repo: source.name,
        page: page + 1,
      });
      setList({
        branches: [...new Set([...list.branches, ...next.branches])],
        more: next.more,
      });
      setPage(page + 1);
    } catch (reason) {
      setError(userMessage(reason, errors.unavailable));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t.browse}
      size='medium'
      className='github-branches'
      command={t.use}
      disabled={!name || name === branch}
      busy={busy}
      error={error}
      onClose={close}
      onSubmit={() => {
        if (name && name !== branch) select(name);
      }}
    >
      <p>{source.name}</p>
      {list.branches.length ? (
        <ChoiceList
          label={t.browse}
          value={name}
          options={list.branches.map((value) => ({
            value,
            label: value,
            note:
              value === branch
                ? t.current
                : value === source.branch
                  ? t.default
                  : undefined,
          }))}
          onChange={(value) => {
            if (!busy) setName(value);
          }}
        />
      ) : (
        <p>{t.empty}</p>
      )}
      {first.more && (
        <button
          type='button'
          className='link-button'
          disabled={busy || !list.more}
          onClick={() => void load()}
        >
          <Label options={[t.more, t.loading, t.loaded]}>
            {busy ? (
              <Loading>{t.loading}</Loading>
            ) : list.more ? (
              t.more
            ) : (
              t.loaded
            )}
          </Label>
        </button>
      )}
    </Modal>
  );
}

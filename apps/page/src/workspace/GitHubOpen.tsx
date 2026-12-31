import { attachTarget, checkedPull } from '../library/githubTargets';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { DocumentTextIcon } from '@heroicons/react/16/solid';
import { ChoiceList, Loading, Modal } from '../editor/Surfaces';
import { formatError, formatMessage, userMessage } from '../editor/locale';
import { githubErrors } from '../library/errors';
import { accountDraft, githubRequest } from '../library/githubAccount';
import { githubAccountErrors } from '../library/messages.en-US';
import { workspaceErrors } from './errors';
import type { GitHubRepo } from '../library/githubProtocol';
import type { PageDocument } from '../library/storage';
import { GitHubMark } from './BrandMarks';
import { ExternalLink } from './ExternalLink';
import {
  belongsTo,
  projectsFor,
  type GitHubWorkspace,
} from '../library/githubWorkspace';
import {
  gitAccount as t,
  gitSync as s,
  gitSettings,
  gitProject as project,
} from './messages.en-US';

type Connection = {
  close: () => void;
  connected: (login: string) => void;
};

export function GitHubConnect({ close, connected }: Connection) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const notify = useEffectEvent(connected);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function fail(reason: unknown) {
      if (signal.aborted) return;
      setCode('');
      setError(
        userMessage(reason, formatError(githubAccountErrors.unavailable))
      );
    }
    async function poll(delay: number) {
      const { login } = await githubRequest({ action: 'poll' }, signal);
      if (signal.aborted) return;
      if (login) notify(login);
      else timer = setTimeout(() => void poll(delay).catch(fail), delay);
    }
    async function start() {
      const device = await githubRequest({ action: 'start' }, signal);
      if (signal.aborted) return;
      setCode(device.code);
      const delay = device.interval * 1000;
      timer = setTimeout(() => void poll(delay).catch(fail), delay);
    }
    void start().catch(fail);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [attempt]);

  function cancel() {
    void githubRequest({ action: 'disconnect' }).catch(() => {});
    close();
  }

  // GitHub has already opened in the browser. Keep its code available
  // above the editor even if the Library closes while sign-in is pending.
  return (
    <div className='connection-feedback' role={error ? 'alert' : 'status'}>
      {error ? (
        <span>{error}</span>
      ) : code ? (
        <>
          <ExternalLink href='https://github.com/login/device'>
            {t.verify}
          </ExternalLink>
          <DeviceCode code={code} />
        </>
      ) : (
        <Loading>{t.connecting}</Loading>
      )}
      {error && (
        <button
          type='button'
          onClick={() => {
            setError('');
            retry(attempt + 1);
          }}
        >
          {t.retry}
        </button>
      )}
      <button type='button' onClick={cancel}>
        {t.cancel}
      </button>
    </div>
  );
}

function DeviceCode({ code }: { code: string }) {
  const [result, setResult] = useState<'ready' | 'copied' | 'failed'>('ready');
  const label = result === 'copied' ? t.copied : t.copy;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setResult('copied');
    } catch {
      setResult('failed');
    }
  }
  return (
    <>
      <strong className='device-code'>{code}</strong>
      <button
        type='button'
        aria-label={label}
        title={label}
        onClick={() => void copy()}
      >
        {result === 'copied' ? <Check size={14} /> : <Copy size={14} />}
      </button>
      {result === 'failed' && (
        <span role='alert'>{workspaceErrors.copyGitHubCode}</span>
      )}
    </>
  );
}

type BrowserProps = {
  close: () => void;
  login: string;
  importing: boolean;
  startImport: () => void;
  drafts: readonly PageDocument[];
  add: (doc: PageDocument) => void;
  resume: (id: string) => void;
  workspace?: GitHubWorkspace;
  select: (source: GitHubRepo) => void;
  lookup: () => void;
  settings: () => void;
  create: () => void;
  refresh: (doc: PageDocument) => void;
};

export function GitHubOpen({
  close,
  login,
  importing,
  startImport,
  drafts,
  add,
  resume,
  workspace,
  select,
  settings,
  lookup,
  create,
  refresh,
}: BrowserProps) {
  const [recent] = useState(() => projectsFor(login));
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [files, setFiles] = useState<string[]>([]);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const active = useRef<AbortController>(undefined);

  function run(action: (signal: AbortSignal) => Promise<void>) {
    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    setBusy(true);
    setError('');
    void action(signal)
      .catch((reason: unknown) => {
        if (!signal.aborted)
          setError(userMessage(reason, githubErrors.unavailable));
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
  }

  async function load(number: number, signal: AbortSignal) {
    if (workspace) {
      const data = workspace.pull
        ? await checkedPull(workspace, signal)
        : await githubRequest(
            {
              action: 'files',
              repo: workspace.repo,
              branch: workspace.base ?? workspace.branch,
            },
            signal
          );
      signal.throwIfAborted();
      setFiles(data.files);
    } else {
      const result = await githubRequest(
        { action: 'repos', page: number },
        signal
      );
      signal.throwIfAborted();
      setCanInstall(!!result.canInstall);
      if (number === 1) setChoice('');
      setRepos((prev) => {
        if (number === 1) return result.repos;
        const all = new Map(prev.map((repo) => [repo.name, repo]));
        for (const repo of result.repos) all.set(repo.name, repo);
        return [...all.values()];
      });
      setMore(result.more);
    }
    setPage(number);
  }
  function list(number: number) {
    run((signal) => load(number, signal));
  }
  function refreshAfterInstall() {
    // Fetch once on return from GitHub. Closing the picker or starting
    // another request removes the listener.
    window.addEventListener('focus', () => list(1), {
      once: true,
      signal: active.current?.signal,
    });
  }
  const init = useEffectEvent((signal: AbortSignal) => load(1, signal));
  useEffect(() => {
    active.current = new AbortController();
    const { signal } = active.current;
    void init(signal)
      .catch((reason: unknown) => {
        if (!signal.aborted)
          setError(userMessage(reason, githubErrors.unavailable));
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
    return () => active.current?.abort();
  }, []);

  function open() {
    if (!workspace) {
      const source = available.find((r) => r.name === choice);
      if (source) {
        try {
          select(source);
        } catch (reason) {
          setError(userMessage(reason, githubErrors.unavailable));
        }
      }
      return;
    }
    if (!choice) return;
    const saved = drafts.find(
      (doc) => belongsTo(doc, workspace) && doc.githubTarget?.path === choice
    );
    if (saved?.githubDirty) {
      resume(saved.id);
      close();
      return;
    }
    run(async (signal) => {
      const { repo, branch, base } = workspace;
      const file = await githubRequest(
        { action: 'read', repo, branch: base ?? branch, path: choice },
        signal
      );
      const next = await accountDraft(
        { repo, branch, path: choice, ...file },
        signal
      );
      signal.throwIfAborted();
      if (saved) {
        if (saved.githubSource !== file.text)
          refresh({ ...saved, content: next.content, githubSource: file.text });
        resume(saved.id);
      } else add(attachTarget(next, workspace, choice));
      close();
    });
  }
  const retry = !page && !!error;
  if (!page && busy)
    return (
      <output className='warning'>
        <Loading>{workspace ? s.loading : t.loading}</Loading>{' '}
        <button type='button' onClick={close}>
          {t.cancel}
        </button>
      </output>
    );
  const savedNames = new Set(recent.map((item) => item.repo));
  const available = importing
    ? [
        ...recent.map(
          (item) => repos.find((repo) => repo.name === item.repo) ?? item.source
        ),
        ...repos.filter((repo) => !savedNames.has(repo.name)),
      ]
    : repos;
  const empty = !workspace && !available.length && !more;
  const command = retry
    ? t.retry
    : empty
      ? t.refreshRepos
      : workspace
        ? t.choose
        : importing
          ? project.import
          : s.chooseRepo;
  const choices = workspace
    ? files.map((path) => ({
        value: path,
        label: path,
        icon: <DocumentTextIcon className='inline-icon' />,
      }))
    : available.map(({ name, private: hidden }) => ({
        value: name,
        label: name,
        icon: <GitHubMark />,
        note:
          importing && savedNames.has(name)
            ? project.resume
            : hidden
              ? t.private
              : undefined,
      }));
  return (
    <Modal
      title={workspace?.repo ?? (importing ? project.import : t.open)}
      size='medium'
      error={error}
      command={busy ? <Loading>{t.working}</Loading> : command}
      labels={[t.working, command, t.refreshRepos]}
      disabled={busy || (!choice && !retry && !empty)}
      onClose={close}
      onSubmit={retry || empty ? () => list(1) : open}
    >
      <p>
        {workspace
          ? workspace.pull
            ? formatMessage(s.changedFiles, {
                repo: workspace.pull.repo,
                number: String(workspace.pull.number),
              })
            : formatMessage(t.files, { branch: workspace.branch })
          : importing
            ? project.intro
            : '@' + login}
      </p>
      {choices.length ? (
        <ChoiceList
          label={workspace ? t.choose : t.repos}
          options={choices}
          value={choice}
          onChange={(value) => {
            if (!busy) {
              setChoice(value);
              setError('');
            }
          }}
        />
      ) : (
        !retry && (
          <p>
            {workspace
              ? workspace.pull
                ? s.noChanges
                : t.noFiles
              : canInstall
                ? t.installHelp
                : t.noRepos}
          </p>
        )
      )}
      {!workspace && canInstall && (
        <ExternalLink
          href='https://github.com/apps/gt-page/installations/new'
          onClick={refreshAfterInstall}
        >
          {t.access}
        </ExternalLink>
      )}
      {!importing && (
        <button
          type='button'
          className='link-button'
          disabled={busy}
          onClick={startImport}
        >
          {project.import}
        </button>
      )}
      {workspace ? (
        <div className='github-source'>
          <button
            type='button'
            className='link-button'
            disabled={busy}
            onClick={create}
          >
            {s.new}
          </button>
          <button
            type='button'
            className='link-button'
            disabled={busy}
            onClick={settings}
          >
            {s.settings}
          </button>
        </div>
      ) : (
        <div className='github-source'>
          <button
            type='button'
            className='link-button'
            disabled={busy}
            onClick={lookup}
          >
            {s.lookup}
          </button>
          {more && (
            <button
              type='button'
              className='link-button'
              disabled={busy}
              onClick={() => list(page + 1)}
            >
              {t.more}
            </button>
          )}
        </div>
      )}
      {(!empty || importing) && (
        <p>
          {workspace
            ? workspace.interval
              ? formatMessage(s.automatic, {
                  interval: gitSettings.intervals[workspace.interval],
                })
              : s.manualHelp
            : importing
              ? '@' + login
              : t.help}
        </p>
      )}
    </Modal>
  );
}

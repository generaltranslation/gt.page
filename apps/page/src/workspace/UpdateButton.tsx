import { Download, RefreshCw, RotateCw } from 'lucide-react';
import { Label, Loading } from '../editor/Surfaces';
import { formatMessage } from '../editor/locale';
import type { UpdateState } from './desktopUpdates';
import { workspaceErrors } from './errors';
import { updates as t } from './messages.en-US';

const labels = {
  idle: t.check,
  checking: t.checking,
  current: t.check,
  available: t.download,
  ready: t.restart,
  installing: t.restarting,
  error: t.retry,
};

export const updateLabels = [
  ...new Set(Object.values(labels)),
  formatMessage(t.downloading, { percent: 100 }),
];

const failures = {
  check: workspaceErrors.updateCheck,
  download: workspaceErrors.updateDownload,
  install: workspaceErrors.updateInstall,
};

type Commands = Pick<
  NonNullable<Window['gtPageUpdates']>,
  'check' | 'download' | 'install'
>;

// Settings and the toolbar always offer the same next step. Only an explicit
// restart can interrupt editing, so checking and downloading stay available.
export function updateAction(
  state: UpdateState,
  commands: Commands,
  restartBlocked?: string
) {
  const { phase } = state;
  const blocked = phase === 'ready' && restartBlocked;
  const loading =
    phase === 'checking' || phase === 'downloading' || phase === 'installing';
  const label =
    phase === 'downloading'
      ? formatMessage(t.downloading, { percent: state.percent })
      : labels[phase];
  const status =
    blocked ||
    ('version' in state
      ? formatMessage(t.version, { version: state.version })
      : phase === 'current'
        ? t.current
        : '');

  return {
    state,
    label,
    status,
    command: loading ? <Loading>{label}</Loading> : label,
    error: phase === 'error' ? failures[state.action] : undefined,
    run:
      blocked || loading
        ? undefined
        : () => {
            if (phase === 'ready') commands.install();
            else if (phase === 'available') commands.download();
            else commands.check();
          },
  };
}

export type UpdateAction = ReturnType<typeof updateAction>;

export function UpdateButton({
  update,
  openSettings,
}: {
  update: UpdateAction;
  openSettings: () => void;
}) {
  const { state, label, status, command, error, run } = update;
  if (
    !('version' in state) &&
    (state.phase !== 'error' || state.action === 'check')
  )
    return null;
  const Icon = error
    ? RotateCw
    : state.phase === 'ready' || state.phase === 'installing'
      ? RefreshCw
      : Download;
  return (
    <button
      type='button'
      className='desktop-update'
      aria-label={label}
      aria-disabled={!run || undefined}
      title={formatMessage(t.hint, { label, detail: error || status })}
      onClick={() => {
        // Show the result of a retry even if the check itself fails.
        if (error) openSettings();
        run?.();
      }}
      onKeyDown={(event) => {
        // A cached update can become ready before Enter is released.
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
    >
      <Icon size={16} />
      <Label options={updateLabels}>{command}</Label>
      {state.phase === 'downloading' && (
        <progress aria-label={label} max={100} value={state.percent} />
      )}
    </button>
  );
}

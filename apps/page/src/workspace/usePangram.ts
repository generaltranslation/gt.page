import { useEffect, useState } from 'react';
import { userMessage } from '../editor/locale';
import type { ExternalCheck, RuleInfo } from '../grading/document';
import { pangram as t } from '../library/messages.en-US';
import {
  pangramAccount,
  pangramProblems,
  pangramScanner,
} from '../library/pangram';
import {
  pangramEditDelay,
  type PangramAction,
  type PangramStatus,
} from '../library/pangramProtocol';
import {
  pangramMatches,
  pangramPassages,
  scanText,
} from '../library/pangramPassages';
import { isDesktop } from '../library/platform';
import { connectionMarks, pangramOrange } from './brandPaths';
import { pangramDialog } from './messages.en-US';
import { useConnectionSetup, type ConnectionSetup } from './useConnectionSetup';

export const pangramRule: RuleInfo = {
  id: 'pangram.likelyAI',
  name: t.issue,
  description: t.advice,
  color: pangramOrange,
  mark: connectionMarks.pangram,
};

export type PangramAccount = {
  connected: boolean;
  enabled: boolean;
  pending: boolean;
  error: string;
  busy: boolean;
  scanning: boolean;
  // Why the last check failed, shown in Pangram Settings.
  problem: string;
  unavailable: string;
  update: (action: Exclude<PangramAction, 'status'>) => Promise<boolean>;
  stop: () => void;
  clearError: () => void;
  setup: ConnectionSetup;
  connect: () => void;
  // Stops a sign-in, or disconnects from the setup window.
  end: () => void;
};

type Scan = {
  key: string;
  check?: ExternalCheck;
  // Unset until the check settles, including the quiet period after an edit.
  // Empty unless it failed.
  message?: string;
  controller?: AbortController;
};

function connectionChanged(message: string) {
  return (
    message === pangramProblems.expired ||
    message === pangramProblems.storage ||
    message === pangramProblems.access
  );
}

export function usePangram(safe: boolean, key: string, unavailable: string) {
  const available = isDesktop && !safe;
  const [account, setAccount] = useState<PangramStatus>({
    connected: false,
    enabled: false,
    pending: false,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<Scan>();
  const {
    controls: setup,
    start,
    resume,
    drop,
  } = useConnectionSetup(
    { connected: account.connected, waiting: busy || account.pending },
    () => void update('enable')
  );
  const [detect] = useState(() => pangramScanner());
  // Send nothing while the setup window still offers a way to cancel.
  const allowed =
    available && !unavailable && account.connected && !busy && !setup.open;
  const automatic = allowed && account.enabled;

  // Ignore an older poll if a sign-in or cancellation overtakes it.
  const [sync] = useState(() => {
    let latest = 0;
    return async (action: PangramAction) => {
      const id = ++latest;
      try {
        const result = await pangramAccount(action);
        if (id !== latest) return false;
        setAccount(result);
        if (result.pending) resume();
        setError(result.notice ? pangramProblems[result.notice] : '');
        return !result.notice;
      } catch (reason) {
        if (id === latest)
          setError(userMessage(reason, pangramProblems.failed));
        return false;
      }
    };
  });
  async function update(action: Exclude<PangramAction, 'status'>) {
    setError('');
    setBusy(true);
    setCurrent(undefined);
    try {
      return await sync(action);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (available) void sync('status');
  }, [available, sync]);
  useEffect(() => {
    if (!available || !account.pending || busy) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    function poll() {
      timeout = setTimeout(async () => {
        await sync('status');
        if (active) poll();
      }, 800);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [available, account.pending, busy, sync]);

  // Each document opens with a full scan. Later edits compare against it.
  function prepare(): Scan {
    const passages = pangramPassages((text, signal) =>
      detect(text, signal, true)
    );
    const check: ExternalCheck = {
      rule: pangramRule,
      recheckAfterEdit: pangramEditDelay,
      plan(snapshot) {
        const text = scanText(snapshot);
        if (!text) return { kept: [], pending: [] };
        // Formatting changes and an undone edit leave nothing to check.
        if (passages.unchanged(text)) setCurrent({ key, check, message: '' });
        const { kept, pending } = passages.plan(text);
        return { kept: pangramMatches(kept), pending };
      },
      onInvalidate() {
        setCurrent((last) => {
          if (last?.check !== check) return last;
          return last.message !== undefined || last.controller
            ? { key, check }
            : last;
        });
      },
      async run(snapshot, request) {
        const text = scanText(snapshot);
        if (text === '') {
          setCurrent({ key, check, message: '' });
          return [];
        }
        if (text && passages.unchanged(text))
          return pangramMatches(passages.plan(text).kept);
        const controller = new AbortController();
        const signal = AbortSignal.any([request, controller.signal]);
        setCurrent({ key, check, controller });
        try {
          const { gradePangram } = await import('../library/pangramCheck');
          const findings = await gradePangram(
            snapshot,
            signal,
            (text, active) => passages.scan(text, active)
          );
          signal.throwIfAborted();
          setCurrent({ key, check, message: '' });
          return findings;
        } catch (reason) {
          if (!signal.aborted) {
            const message = userMessage(reason, pangramProblems.failed);
            setCurrent({ key, check, message });
            if (connectionChanged(message)) void sync('status');
          }
          return text ? pangramMatches(passages.remaining(text)) : [];
        }
      },
    };
    return { key, check };
  }

  const watching = current?.check?.recheckAfterEdit !== undefined;
  if (watching !== automatic || (current && (current.key !== key || !allowed)))
    setCurrent(automatic ? prepare() : undefined);

  function stop() {
    current?.controller?.abort();
    setCurrent(
      automatic ? { key, check: current?.check, message: '' } : undefined
    );
  }
  const controls: PangramAccount = {
    connected: account.connected,
    enabled: account.enabled,
    pending: account.pending,
    error,
    busy,
    scanning: !!current?.controller,
    problem: current?.message ?? '',
    unavailable,
    update,
    stop,
    clearError: () => setError(''),
    setup,
    connect() {
      start();
      void update('login');
    },
    end() {
      drop();
      void update(account.connected ? 'logout' : 'cancel');
    },
  };
  // Show progress before the request starts, so a clean page never looks done.
  const waiting = current?.check && current.message === undefined;
  return {
    controls,
    check: current?.check,
    progress: waiting ? pangramDialog.checking : undefined,
  };
}

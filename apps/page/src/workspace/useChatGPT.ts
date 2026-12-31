import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  cachedChatGPTFixes,
  chatGPTAccount,
  chatGPTFixes,
  type ChatGPTAction,
  type ChatGPTRequest,
  type ChatGPTStatus,
} from '../library/chatgpt.ts';
import { isDesktop } from '../library/platform.ts';
import { fixSession } from '../editor/fixes.ts';
import { userMessage } from '../editor/locale.ts';
import { chatErrors } from '../remix/errors.ts';
import {
  useConnectionSetup,
  type ConnectionSetup,
} from './useConnectionSetup.ts';

export type ChatGPTAccount = {
  status?: ChatGPTStatus;
  setup: ConnectionSetup;
  // The latest sign-in, or the request to enable fixes after it.
  busy: boolean;
  error: string;
  clearError: () => void;
  connect: (newAccount?: boolean) => void;
  // Stops a sign-in, or disconnects from the setup window.
  end: () => void;
  refresh: () => Promise<ChatGPTStatus>;
  update: (action: ChatGPTAction) => Promise<ChatGPTStatus>;
};

export function useChatGPT(safe: boolean): ChatGPTAccount | undefined {
  const available = isDesktop && !safe;
  const [status, setStatus] = useState<ChatGPTStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { controls, start, resume, drop } = useConnectionSetup(
    { connected: !!status?.connected, waiting: busy || !!status?.pending },
    () =>
      void attempt({
        action: 'settings',
        enabled: true,
        model: status?.model ?? '',
      })
  );
  const [update] = useState(() => {
    let latest = 0;
    return async (action: ChatGPTRequest) => {
      const id = ++latest;
      const next = await chatGPTAccount(action);
      if (latest === id) {
        if (next.pending) resume();
        setStatus((last) =>
          last?.connected &&
          next.connected &&
          last.deferred === next.deferred &&
          last.model === next.model &&
          last.enabled === next.enabled &&
          last.email === next.email &&
          last.notice === next.notice
            ? last
            : next
        );
      }
      return next;
    };
  });
  async function attempt(action: ChatGPTAction) {
    setBusy(true);
    setError('');
    try {
      await update(action);
    } catch (reason) {
      setError(userMessage(reason, chatErrors.connection));
    } finally {
      setBusy(false);
    }
  }
  const refresh = useCallback(() => update({ action: 'status' }), [update]);
  useEffect(() => {
    if (available)
      void update({ action: 'status', startup: true }).catch(() => {});
  }, [available, update]);

  // Keep tracking an in-flight browser sign-in even with the Library closed.
  useEffect(() => {
    if (!available || !status?.pending) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await refresh();
        if (!next.pending) return;
      } catch (reason) {
        if (!active) return;
        const notice = userMessage(reason, chatErrors.connection);
        setStatus((last) => (last?.pending ? { ...last, notice } : last));
      }
      if (active) timer = setTimeout(() => void poll(), 1000);
    }
    timer = setTimeout(() => void poll(), 1000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [available, status?.pending, refresh]);

  if (!available) return;
  return {
    status,
    refresh,
    update,
    setup: controls,
    busy,
    error,
    clearError: () => setError(''),
    connect(newAccount) {
      start();
      void attempt({ action: 'login', ...(newAccount && { newAccount }) });
    },
    end() {
      drop();
      void attempt({ action: status?.connected ? 'logout' : 'cancel' });
    },
  };
}

export function useChatGPTFixes(account?: ChatGPTAccount) {
  const status = account?.status;
  const refresh = account?.refresh;
  // Send nothing while the setup window still offers a way to cancel, or while
  // a cancellation is on its way.
  const settingUp = !!account && (account.setup.open || account.busy);
  // A new identity or model invalidates suggestions already in the editor.
  return useMemo(() => {
    if (
      !refresh ||
      settingUp ||
      !status?.connected ||
      status.deferred ||
      !status.enabled
    )
      return;
    return fixSession(async (issues, signal, config) => {
      try {
        return await chatGPTFixes(issues, signal, config);
      } catch (error) {
        if (!signal.aborted) void refresh().catch(() => {});
        throw error;
      }
    }, cachedChatGPTFixes);
  }, [status, refresh, settingUp]);
}

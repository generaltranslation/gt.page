import { formatErrors, UserError } from '../editor/locale.ts';
import { pangramErrors } from './messages.en-US.ts';
import { isDesktop } from './platform.ts';
import type {
  PangramAction,
  PangramRange,
  PangramStatus,
} from './pangramProtocol.ts';

export const pangramProblems = /* @__PURE__ */ formatErrors(pangramErrors);

async function request<T>(body: object, signal?: AbortSignal): Promise<T> {
  if (!isDesktop) throw new UserError(pangramProblems.access);
  const response = await fetch('/pangram', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    body: JSON.stringify(body),
    signal,
  });
  const data = await response.json();
  if (!response.ok) {
    const code: keyof typeof pangramProblems = data?.error;
    throw new UserError(
      Object.hasOwn(pangramProblems, code)
        ? pangramProblems[code]
        : pangramProblems.failed
    );
  }
  return data;
}

export function pangramAccount(action: PangramAction) {
  return request<PangramStatus>({ action });
}

// Pangram checks one text at a time. A newly opened document waits until the
// check on the previous one has stopped.
export function pangramScanner(detect = scanPangram) {
  let tail = Promise.resolve();
  return (text: string, signal: AbortSignal, automatic = false) => {
    const job = tail.then(() => {
      signal.throwIfAborted();
      return detect(text, signal, automatic);
    });
    tail = job.then(
      () => {},
      () => {}
    );
    return job;
  };
}

export async function scanPangram(
  text: string,
  signal: AbortSignal,
  automatic = false
) {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  // Aborting an Electron renderer fetch does not always abort the handler.
  let stopping: Promise<unknown> | undefined;
  const stop = () => {
    stopping = request({ action: 'stop', requestId }).catch(() => {});
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const { ranges } = await request<{ ranges: PangramRange[] }>(
      { action: 'scan', requestId, text, automatic },
      signal
    );
    signal.throwIfAborted();
    return ranges;
  } finally {
    signal.removeEventListener('abort', stop);
    if (stopping) await stopping;
  }
}

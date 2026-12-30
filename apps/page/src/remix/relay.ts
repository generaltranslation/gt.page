import { UserError } from '../editor/locale.ts';
import { desktopErrors } from './errors.ts';
import type { Pairing } from './desktop.ts';
import type { ToolCall } from './toolDefinitions.ts';

type Access = { token: string; owner: string; expires: number };
type Poll = {
  connected: boolean;
  call?: { id: string; name: string; args: unknown };
};

async function manage<T>(
  action: string,
  input: object,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch('/auth/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...input }),
    cache: 'no-store',
    redirect: 'error',
    keepalive: action === 'end',
    signal,
  });
  if (action === 'result' && response.status === 409) return {} as T;
  if (!response.ok) throw new UserError(desktopErrors.pairing);
  return response.json();
}

// The owning tab receives calls. Only the paired browser can submit them.
export async function relay(
  signal: AbortSignal,
  call: ToolCall,
  update: (status: 'waiting' | 'connected') => void,
  pairing: Pairing
) {
  const access = await manage<Access>('share', pairing);
  const end = () => void manage('end', access).catch(() => {});
  const stopped = () => signal.aborted;
  if (stopped()) return end();
  signal.addEventListener('abort', end, { once: true });
  try {
    update('waiting');
    let connected = false;
    while (!stopped()) {
      const data = await manage<Poll>('poll', access, signal);
      signal.throwIfAborted();
      if (data.connected && !connected) {
        connected = true;
        update('connected');
      }
      if (!data.call) continue;
      const { id, name, args } = data.call;
      const result = await call(name, args, signal);
      signal.throwIfAborted();
      await manage('result', { ...access, id, result }, signal);
    }
  } finally {
    signal.removeEventListener('abort', end);
    if (!stopped()) end();
  }
}

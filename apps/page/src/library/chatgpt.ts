import type { FixResult, SuggestFixes } from '../editor/fixes.ts';
import { UserError } from '../editor/locale.ts';
import { chatErrors } from '../remix/errors.ts';
import type { ChatGPTModel } from './chatgptModels.ts';
import { isDesktop } from './platform.ts';

export type ChatGPTStatus = {
  // A startup hint cannot authorize fixes.
  deferred?: boolean;
  connected: boolean;
  pending: boolean;
  // These two preferences only apply to automatic writing suggestions.
  enabled: boolean;
  model: string;
  email?: string;
  savedEmail?: string;
  notice?: string;
};

export type ChatGPTAction =
  | { action: 'login'; newAccount?: boolean }
  | { action: 'logout' | 'cancel' }
  | { action: 'settings'; enabled: boolean; model: string };

export type ChatGPTRequest =
  | ChatGPTAction
  | { action: 'status'; startup?: true };

async function request<T>(body: object, signal?: AbortSignal): Promise<T> {
  if (!isDesktop) throw new UserError(chatErrors.local);
  const response = await fetch('/chatgpt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    cache: 'no-store',
    signal,
  });
  const result = await response.json();
  if (!response.ok)
    throw new UserError(
      typeof result?.error === 'string' ? result.error : chatErrors.failed
    );
  return result;
}

export function chatGPTAccount(input: ChatGPTRequest) {
  return request<ChatGPTStatus>(input);
}

export function chatGPTModels(signal: AbortSignal) {
  return request<{
    models: ChatGPTModel[];
    defaultModel: string;
  }>({ action: 'models' }, signal);
}

export const cachedChatGPTFixes: SuggestFixes = async (
  issues,
  signal,
  config
) => {
  const { fixes } = await request<{ fixes: FixResult[] }>(
    { action: 'cachedFixes', issues, config },
    signal
  );
  return fixes;
};

export const chatGPTFixes: SuggestFixes = async (issues, signal, config) => {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  // A cancelled renderer fetch doesn't always abort Electron's protocol
  // handler. Stop only the batch owned by this request.
  const stop = () => {
    void request({ action: 'stop', requestId }).catch(() => {});
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const { fixes } = await request<{ fixes: FixResult[] }>(
      { action: 'fixes', issues, requestId, config },
      signal
    );
    return fixes;
  } finally {
    signal.removeEventListener('abort', stop);
  }
};

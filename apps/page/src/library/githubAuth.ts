import { UserError } from '../editor/locale.ts';
import { githubAuthErrors } from './errors.ts';

export type GitHubAccess = 'public' | 'private';

async function auth(path: string, signal: AbortSignal, body?: object) {
  const response = await fetch('/auth/github/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: JSON.stringify(body),
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new UserError(githubAuthErrors.failed);
  return response.json();
}

export async function githubConfigured(signal: AbortSignal): Promise<boolean> {
  try {
    return (await auth('config', signal)).configured === true;
  } catch {
    signal.throwIfAborted();
    return false;
  }
}

function receiveCode(popup: Window, url: URL, signal: AbortSignal) {
  const state = url.searchParams.get('state');
  if (
    url.origin + url.pathname !== 'https://github.com/login/oauth/authorize' ||
    !state ||
    url.username ||
    url.password
  )
    throw new UserError(githubAuthErrors.failed);
  signal.throwIfAborted();
  popup.location.replace(url.href);
  return new Promise<string>((resolve, reject) => {
    const cancel = () => finish();
    const timer = setInterval(() => {
      if (popup.closed) cancel();
    }, 500);
    function finish(code?: string) {
      clearInterval(timer);
      window.removeEventListener('message', receive);
      signal.removeEventListener('abort', cancel);
      if (code) resolve(code);
      else reject(new UserError(githubAuthErrors.failed));
    }
    function receive(event: MessageEvent) {
      if (
        event.origin !== window.location.origin ||
        event.source !== popup ||
        event.data?.type !== 'gt.page:github'
      )
        return;
      const { state: returned, code } = event.data;
      finish(returned === state && typeof code === 'string' ? code : undefined);
    }
    window.addEventListener('message', receive);
    signal.addEventListener('abort', cancel);
  });
}

// Open synchronously within the user gesture. The popup never sees the
// PKCE ticket or the resulting user token, which stay in the opening tab.
export async function connectGitHub(
  signal: AbortSignal,
  access: GitHubAccess = 'public'
): Promise<string> {
  signal.throwIfAborted();
  const popup = window.open('', '_blank', 'popup,width=600,height=760');
  if (!popup) throw new UserError(githubAuthErrors.blocked);
  try {
    const attempt = AbortSignal.any([signal, AbortSignal.timeout(300_000)]);
    const start = await auth('start', attempt, { access });
    const url = new URL(start.url);
    const code = await receiveCode(popup, url, attempt);
    const { token } = await auth('callback', attempt, {
      code,
      state: url.searchParams.get('state'),
      ticket: start.ticket,
    });
    if (typeof token !== 'string' || !token)
      throw new UserError(githubAuthErrors.failed);
    return token;
  } catch {
    signal.throwIfAborted();
    throw new UserError(githubAuthErrors.failed);
  } finally {
    popup.close();
  }
}

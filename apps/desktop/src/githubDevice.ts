import {
  GitHubError,
  httpFailure,
  responseLimit,
  type GitHubDevice,
} from './githubApi.ts';

// Public identifier of https://github.com/apps/gt-page. The device flow
// needs no app secret or private key.
export const gtPageClientId = 'Iv23lirlhSVvjfU2lxO2';

// The system browser sees GitHub's verification page. The renderer gets only
// the short code to display. The grant and credential stay in this process.
const verification = 'https://github.com/login/device';
const api = 'https://api.github.com';
type Attempt = {
  device: string;
  expires: number;
  interval: number;
  next: number;
};

async function request(
  url: string,
  init: RequestInit,
  signal: AbortSignal,
  limit = 2 * 1024 * 1024
) {
  const response = await fetch(url, {
    ...init,
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
  });
  if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {});
    throw httpFailure(
      response.status,
      response.headers.has('retry-after') ||
        response.headers.get('x-ratelimit-remaining') === '0'
    );
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > limit) {
      void reader.cancel().catch(() => {});
      throw new GitHubError('large');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createDevice(
  clientId: string,
  open: (href: string) => Promise<void>
): GitHubDevice {
  let attempt: Attempt | undefined;
  let token: string | undefined;
  let generation = 0;

  function close() {
    generation++;
    attempt = undefined;
    token = undefined;
  }

  async function post(
    path: string,
    fields: Record<string, string>,
    signal: AbortSignal
  ) {
    const data = await request(
      'https://github.com/login/' + path,
      {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ client_id: clientId, ...fields }),
      },
      signal,
      8192
    );
    if (
      data?.error === 'device_flow_disabled' ||
      data?.error === 'incorrect_client_credentials'
    )
      throw new GitHubError('setup');
    return data;
  }

  return {
    close,
    canInstall: clientId === gtPageClientId,
    async start(signal) {
      close();
      if (!clientId.trim()) throw new GitHubError('setup');
      const current = generation;
      const data = await post('device/code', {}, signal);
      signal.throwIfAborted();
      if (generation !== current) throw new GitHubError('cancelled');
      if (
        data?.verification_uri !== verification ||
        typeof data.device_code !== 'string' ||
        !data.device_code ||
        typeof data.user_code !== 'string' ||
        !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(data.user_code) ||
        !Number.isSafeInteger(data.expires_in) ||
        data.expires_in < 1 ||
        !Number.isSafeInteger(data.interval) ||
        data.interval < 1
      )
        throw new GitHubError('unavailable');
      attempt = {
        device: data.device_code,
        interval: data.interval,
        next: Date.now() + data.interval * 1000,
        expires: Date.now() + Math.min(data.expires_in, 900) * 1000,
      };
      // The inline code also has a link if the OS cannot launch a browser.
      await open(verification).catch(() => {});
      return { code: data.user_code, interval: data.interval };
    },
    async poll(signal) {
      const pending = attempt;
      if (!pending || pending.expires <= Date.now()) {
        close();
        throw new GitHubError('expired');
      }
      if (Date.now() < pending.next) return { ready: false };
      pending.next = Date.now() + pending.interval * 1000;
      const data = await post(
        'oauth/access_token',
        {
          device_code: pending.device,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        },
        signal
      );
      signal.throwIfAborted();
      if (attempt !== pending) throw new GitHubError('cancelled');
      if (data?.error === 'slow_down') {
        pending.interval += 5;
        pending.next = Date.now() + pending.interval * 1000;
        return { ready: false };
      }
      if (data?.error === 'authorization_pending') return { ready: false };
      attempt = undefined;
      if (data?.error === 'access_denied') throw new GitHubError('denied');
      if (data?.error === 'expired_token') throw new GitHubError('expired');
      if (
        data?.error ||
        typeof data?.access_token !== 'string' ||
        !data.access_token
      )
        throw new GitHubError('unavailable');
      token = data.access_token;
      return { ready: true };
    },
    async session(path, signal, update) {
      if (!token) throw new GitHubError('disconnected');
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
        throw new GitHubError('invalid');
      return request(
        api + path,
        {
          method: update?.method ?? 'GET',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'GT-Page',
            'X-GitHub-Api-Version': '2026-03-10',
            Authorization: 'Bearer ' + token,
            ...(update && { 'Content-Type': 'application/json' }),
          },
          body: update && JSON.stringify(update.body),
        },
        signal,
        responseLimit(path)
      );
    },
  };
}

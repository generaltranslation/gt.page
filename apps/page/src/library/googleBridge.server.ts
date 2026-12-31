import { createHash, randomBytes } from 'node:crypto';
import {
  body,
  fromApp,
  headers,
  isLoopback,
  json,
} from '../remix/local.server.ts';
import { connectionCallback } from './connectionPage.server.ts';
import {
  googleDriveScope,
  openResult,
  validFile,
  validToken,
  type GoogleTask,
} from './googleAuthorization.ts';
import { appOrigin, companionOrigin } from './platform.ts';

type Pending = {
  requestId?: string;
  authorization?: ReturnType<typeof authorize>;
  claim?: string;
  task: GoogleTask;
  key: CryptoKey;
  finish: (response: Response) => void;
};

const redirectUri = companionOrigin + '/google/callback';

// A Desktop OAuth client can go straight to Google in the default browser.
// Keep the PKCE verifier in the main process and the token in memory only.
function authorize(clientId: string) {
  const state = randomBytes(32).toString('hex');
  const verifier = randomBytes(32).toString('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: googleDriveScope,
    prompt: 'select_account',
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return { href: url.href, clientId, state, verifier };
}

async function exchange(login: ReturnType<typeof authorize>, code: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: login.clientId,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: login.verifier,
      code,
    }),
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return;
  const data: Record<string, unknown> = await response.json();
  if (
    data.token_type !== 'Bearer' ||
    typeof data.scope !== 'string' ||
    !data.scope.split(' ').includes(googleDriveScope) ||
    typeof data.expires_in !== 'number'
  )
    return;
  const session = {
    value: data.access_token,
    expires: Date.now() + data.expires_in * 1000,
  };
  if (validToken(session)) return session;
}

function invite(attempt: Pending) {
  attempt.claim = randomBytes(32).toString('hex');
  return companionOrigin + '/google.html#' + attempt.claim;
}

async function revoke(token: string) {
  try {
    const response = await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      body: new URLSearchParams({ token }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    return json({}, response.ok ? 200 : 502);
  } catch {
    return json({}, 502);
  }
}

export function createGoogleBridge(open: (href: string) => Promise<void>) {
  let pending: Pending | undefined;
  function close() {
    pending?.finish(json({}, 410));
  }

  // Only reached through the editor's private protocol. Hold its original
  // request open so no HTTP endpoint can ever poll for the sign-in result.
  async function app(request: Request) {
    if (
      request.method !== 'POST' ||
      request.headers.get('content-type') !== 'application/json'
    )
      return json({}, 403);
    const input = await body(request).catch(() => undefined);
    if (!input) return json({}, 400);
    const { pick, id, session, desktopClientId, requestId } = input;
    if (
      requestId !== undefined &&
      (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId))
    )
      return json({}, 400);
    if (request.url === appOrigin + '/google/cancel') {
      if (requestId && pending?.requestId === requestId) close();
      return json({});
    }
    if (request.url === appOrigin + '/google/revoke') {
      if (!validToken(session)) return json({}, 400);
      return revoke(session.value);
    }
    if (
      request.url !== appOrigin + '/google/authorize' ||
      typeof pick !== 'boolean' ||
      (id !== undefined && (!pick || !validFile(id))) ||
      (session !== undefined && (!pick || !validToken(session))) ||
      (desktopClientId !== undefined &&
        (session !== undefined ||
          typeof desktopClientId !== 'string' ||
          !/^[\w-]{1,256}\.apps\.googleusercontent\.com$/.test(
            desktopClientId
          )))
    )
      return json({}, 400);

    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    if (request.signal.aborted) return json({}, 410);
    close();
    return new Promise<Response>((resolve) => {
      const cancel = () => finish(json({}, 410));
      const timer = setTimeout(cancel, 180000);
      timer.unref();
      function finish(response: Response) {
        if (pending !== attempt) return;
        pending = undefined;
        clearTimeout(timer);
        request.signal.removeEventListener('abort', cancel);
        resolve(response);
      }
      const authorization = desktopClientId
        ? authorize(desktopClientId)
        : undefined;
      const attempt: Pending = {
        requestId,
        authorization,
        task: { pick, id, session },
        key,
        finish,
      };
      pending = attempt;
      request.signal.addEventListener('abort', cancel, { once: true });
      void open(authorization?.href ?? invite(attempt)).catch(cancel);
    });
  }

  async function callback(request: Request) {
    const url = new URL(request.url);
    const params = url.searchParams;
    const attempt = pending;
    const login = attempt?.authorization;
    if (
      !attempt ||
      !login ||
      request.method !== 'GET' ||
      url.origin + url.pathname !== redirectUri ||
      !isLoopback(request, url) ||
      params.getAll('state').length !== 1 ||
      params.get('state') !== login.state
    )
      return json({}, 403);
    // Consume state before the network round trip to reject duplicate callbacks.
    attempt.authorization = undefined;
    const code = params.get('code');
    const session =
      code && params.getAll('code').length === 1 && !params.has('error')
        ? await exchange(login, code).catch(() => undefined)
        : undefined;
    if (attempt !== pending) return json({}, 410);
    if (!session) {
      attempt.finish(
        json(params.get('error') === 'access_denied' ? {} : { failure: 'auth' })
      );
      return connectionCallback('google', false);
    }
    if (attempt.task.pick) {
      // Continue to Picker in this same tab using the single-use handoff.
      attempt.task.session = session;
      return new Response(null, {
        status: 303,
        headers: { ...headers, location: invite(attempt) },
      });
    }
    attempt.finish(json({ session }));
    return connectionCallback('google', true);
  }

  async function browser(request: Request) {
    const url = new URL(request.url);
    if (
      url.origin !== companionOrigin ||
      !isLoopback(request, url) ||
      !fromApp(request, url)
    )
      return json({}, 403);
    const input = await body(request).catch(() => undefined);
    const attempt = pending;
    if (!input || !attempt) return json({}, 410);
    if (url.pathname === '/google/claim') {
      if (!attempt.claim || attempt.claim !== input.claim) return json({}, 410);
      attempt.claim = '';
      const key = await crypto.subtle.exportKey('jwk', attempt.key);
      if (attempt !== pending) return json({}, 410);
      return json({ task: attempt.task, key });
    }
    if (url.pathname !== '/google/finish' || attempt.claim !== '')
      return json({}, 403);
    const result = await openResult(attempt.key, input).catch(() => undefined);
    if (!result || attempt !== pending) return json({}, 410);
    attempt.finish(json(result));
    return json({});
  }

  return { app, browser, callback, close };
}

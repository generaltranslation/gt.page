import { base64url, EncryptJWT, jwtDecrypt } from 'jose';
import { body, fromApp, headers, json } from '../remix/local.server.ts';
import { githubAuth } from './messages.en-US.ts';

function registration(request: Request) {
  const { origin, protocol, hostname } = new URL(request.url);
  if (
    protocol !== 'https:' &&
    !(
      protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
    )
  )
    return;
  const client = globalThis.process.env.GITHUB_CLIENT_ID?.trim();
  const secret = globalThis.process.env.GITHUB_CLIENT_SECRET?.trim();
  if (client && secret)
    return { client, secret, callback: origin + '/auth/github/callback' };
}

export function githubConfig(request: Request) {
  return json({ configured: !!registration(request) });
}

async function digest(text: string) {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  );
}

function ticketKey(secret: string) {
  return digest('gt.page/github/login/' + secret);
}

export async function githubStart(request: Request) {
  const app = registration(request);
  if (!app || !fromApp(request, new URL(request.url))) return json(null, 403);
  const input = await body(request).catch(() => undefined);
  if (!input) return json(null, 400);
  const { access = 'public' } = input;
  if (access !== 'public' && access !== 'private') return json(null, 400);
  // Only an explicit request for private repositories can widen the grant.
  const scope = access === 'private' ? 'repo' : 'public_repo';
  const state = crypto.randomUUID();
  const verifier = base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
  const url = new URL('https://github.com/login/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: app.client,
    redirect_uri: app.callback,
    scope,
    state,
    code_challenge: base64url.encode(await digest(verifier)),
    code_challenge_method: 'S256',
  }).toString();
  // The opening tab keeps the ticket in memory. No shared session store or
  // cookie is needed, even when different servers handle start and exchange.
  const ticket = await new EncryptJWT({ state, verifier, scope })
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuer(app.client)
    .setAudience(app.callback)
    .setExpirationTime('5m')
    .encrypt(await ticketKey(app.secret));
  return json({ url: url.href, ticket });
}

// The callback page contains no credentials or reflected URL parameters.
export function githubCallback() {
  const nonce = crypto.randomUUID();
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><title>gt.page</title>
    <p>${githubAuth.return}</p>
    <script nonce="${nonce}">
      const query = new URLSearchParams(location.search)
      history.replaceState(null, '', location.pathname)
      const single = name => query.getAll(name).length === 1 ? query.get(name) : null
      window.opener?.postMessage({
        type: 'gt.page:github',
        state: single('state'),
        code: query.has('error') ? null : single('code')
      }, location.origin)
    </script></html>`,
    {
      headers: {
        ...headers,
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy':
          headers['content-security-policy'] +
          "; script-src 'nonce-" +
          nonce +
          "'",
      },
    }
  );
}

export async function githubExchange(request: Request) {
  const app = registration(request);
  if (!app || !fromApp(request, new URL(request.url))) return json(null, 403);
  try {
    const input = await body(request);
    if (
      typeof input?.ticket !== 'string' ||
      input.ticket.length > 2048 ||
      typeof input.code !== 'string' ||
      !/^[\w-]{1,256}$/.test(input.code)
    )
      return json(null, 400);
    const { payload } = await jwtDecrypt(
      input.ticket,
      await ticketKey(app.secret),
      {
        issuer: app.client,
        audience: app.callback,
        keyManagementAlgorithms: ['dir'],
        contentEncryptionAlgorithms: ['A256GCM'],
      }
    );
    if (
      input.state !== payload.state ||
      typeof payload.verifier !== 'string' ||
      (payload.scope !== 'public_repo' && payload.scope !== 'repo')
    )
      return json(null, 400);
    const result = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: app.client,
        client_secret: app.secret,
        redirect_uri: app.callback,
        code: input.code,
        code_verifier: payload.verifier,
      }),
    });
    if (result.ok) {
      const { token_type, access_token, scope: granted } = await result.json();
      // Only the original ticket can determine which grant is acceptable.
      if (
        token_type === 'bearer' &&
        granted === payload.scope &&
        typeof access_token === 'string' &&
        /^gho_[\w-]+$/.test(access_token)
      )
        return json({ token: access_token });
    }
  } catch {
    // Never forward provider or token-decryption errors to the browser.
  }
  return json(null, 400);
}

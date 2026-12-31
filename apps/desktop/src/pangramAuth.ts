import { createHash, randomBytes } from 'node:crypto';
import { companionOrigin } from '../../page/src/library/platform.ts';

// Pin Pangram's advertised issuer and audience. Discovery and callbacks can
// confirm these endpoints, but cannot redirect a code or token elsewhere.
export const resource = 'https://mcp.pangram.com/mcp';
export const issuer = 'https://straightforward-velocity-64.authkit.app';
export const callbackUri = companionOrigin + '/pangram/callback';
const oauth = issuer + '/oauth2/';
const scope = 'openid profile email offline_access';

export type PangramCredentials = {
  clientId: string;
  accessToken: string;
  refreshToken?: string;
  expires: number;
};

// Only a terminal error should cause the host to discard saved credentials.
export class PangramRefreshError extends Error {}

function token(value: unknown): value is string {
  return typeof value === 'string' && /^[\x21-\x7e]{1,16384}$/.test(value);
}

function client(value: unknown): value is string {
  return typeof value === 'string' && /^client_[\w-]{1,128}$/.test(value);
}

export function validCredentials(input: unknown): input is PangramCredentials {
  if (!input || typeof input !== 'object') return false;
  const value = input as Record<string, unknown>;
  return (
    client(value.clientId) &&
    token(value.accessToken) &&
    (value.refreshToken === undefined || token(value.refreshToken)) &&
    typeof value.expires === 'number' &&
    Number.isSafeInteger(value.expires) &&
    value.expires > 0
  );
}

async function request(
  url: string,
  body?: string | URLSearchParams,
  signal?: AbortSignal
) {
  const timeout = AbortSignal.timeout(
    url === oauth + 'revoke' ? 5_000 : 15_000
  );
  return fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(typeof body === 'string' && { 'Content-Type': 'application/json' }),
    },
    body,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
}

async function fields(response: Response): Promise<Record<string, unknown>> {
  // Malformed OAuth replies and bearer credentials must never reach logs.
  const value: unknown = await response.json().catch(() => undefined);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid Pangram response');
  return value as Record<string, unknown>;
}

export async function register(signal?: AbortSignal): Promise<string> {
  const [server, provider] = await Promise.all([
    request(
      new URL(resource).origin + '/.well-known/oauth-protected-resource',
      undefined,
      signal
    ),
    request(
      issuer + '/.well-known/oauth-authorization-server',
      undefined,
      signal
    ),
  ]);
  const [info, auth] = await Promise.all([fields(server), fields(provider)]);
  if (
    !server.ok ||
    !provider.ok ||
    info.resource !== resource ||
    !Array.isArray(info.authorization_servers) ||
    !info.authorization_servers.some((server) => server === issuer) ||
    auth.issuer !== issuer ||
    auth.registration_endpoint !== oauth + 'register' ||
    auth.authorization_endpoint !== oauth + 'authorize' ||
    auth.token_endpoint !== oauth + 'token' ||
    auth.revocation_endpoint !== oauth + 'revoke' ||
    !Array.isArray(auth.code_challenge_methods_supported) ||
    !auth.code_challenge_methods_supported.includes('S256')
  )
    throw new Error('Unexpected Pangram provider');

  const response = await request(
    oauth + 'register',
    JSON.stringify({
      client_name: 'GT Page',
      application_type: 'native',
      redirect_uris: [callbackUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope,
    }),
    signal
  );
  const data = await fields(response);
  if (
    !response.ok ||
    !client(data.client_id) ||
    data.client_secret ||
    (data.token_endpoint_auth_method !== undefined &&
      data.token_endpoint_auth_method !== 'none') ||
    (data.redirect_uris !== undefined &&
      (!Array.isArray(data.redirect_uris) ||
        data.redirect_uris.length !== 1 ||
        data.redirect_uris[0] !== callbackUri))
  )
    throw new Error('Pangram registration failed');
  return data.client_id;
}

export function begin(clientId: string) {
  if (!client(clientId)) throw new Error('Invalid Pangram client');
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(64).toString('base64url');
  const url = new URL(oauth + 'authorize');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUri,
    response_type: 'code',
    scope,
    resource,
    state,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();
  return { url: url.href, state, verifier };
}

async function grant(
  clientId: string,
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<PangramCredentials> {
  const response = await request(
    oauth + 'token',
    new URLSearchParams({
      client_id: clientId,
      resource,
      ...params,
    }),
    signal
  );
  const data = await fields(response);
  if (
    params.grant_type === 'refresh_token' &&
    (response.status === 400 || response.status === 401) &&
    (data.error === 'invalid_grant' || data.error === 'invalid_client')
  )
    throw new PangramRefreshError('Pangram refresh expired');

  const lifetime = data.expires_in;
  if (
    response.status !== 200 ||
    data.error ||
    typeof data.token_type !== 'string' ||
    data.token_type.toLowerCase() !== 'bearer' ||
    typeof lifetime !== 'number' ||
    !Number.isSafeInteger(lifetime) ||
    lifetime <= 0
  )
    throw new Error('Pangram token exchange failed');
  const credentials = {
    clientId,
    accessToken: data.access_token,
    refreshToken:
      data.refresh_token === undefined
        ? params.refresh_token
        : data.refresh_token,
    expires: Date.now() + lifetime * 1000,
  };
  if (!validCredentials(credentials)) throw new Error('Invalid Pangram grant');
  return credentials;
}

export async function exchange(
  clientId: string,
  verifier: string,
  code: string,
  signal?: AbortSignal
): Promise<PangramCredentials> {
  if (!client(clientId) || !token(code) || !/^[\w.~-]{43,128}$/.test(verifier))
    throw new Error('Invalid Pangram login');
  return grant(
    clientId,
    {
      grant_type: 'authorization_code',
      redirect_uri: callbackUri,
      code,
      code_verifier: verifier,
    },
    signal
  );
}

export async function refresh(
  credentials: PangramCredentials,
  signal?: AbortSignal
): Promise<PangramCredentials> {
  if (!validCredentials(credentials) || !credentials.refreshToken)
    throw new PangramRefreshError('Pangram sign-in required');
  return grant(
    credentials.clientId,
    {
      grant_type: 'refresh_token',
      refresh_token: credentials.refreshToken,
    },
    signal
  );
}

// WorkOS only revokes refresh tokens. Access tokens expire on their own.
export async function revoke(credentials: PangramCredentials) {
  if (!credentials.refreshToken) return;
  const response = await request(
    oauth + 'revoke',
    new URLSearchParams({
      client_id: credentials.clientId,
      token_type_hint: 'refresh_token',
      token: credentials.refreshToken,
    })
  );
  void response.body?.cancel().catch(() => {});
  if (!response.ok) throw new Error('Pangram revocation failed');
}

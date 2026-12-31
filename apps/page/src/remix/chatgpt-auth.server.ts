import { UserError } from '../editor/locale.ts';
import { chatAuthErrors } from './errors.ts';
import { createHash, randomBytes } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// Pin OpenAI's production discovery endpoints. Callback parameters and JWT
// headers never choose a destination for credentials or verification keys.
const issuer = 'https://auth.openai.com';
const oauth = issuer + '/api/accounts/oauth/';
const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer));
const resource = 'https://api.openai.com/v1';
const dynamic = 'dynamic_agent_client';
const issuedClient = /^oaiapp_[\w-]+$/;
const planScope = 'chatgpt.tokens.use.direct';

// Only this error type is safe to display to the person signing in.
export class ChatGPTLoginError extends UserError {}

// Only a terminal failure should discard saved credentials.
export class ChatGPTRefreshError extends ChatGPTLoginError {}

export type Credentials = {
  clientId: string;
  subject: string;
  email?: string;
  idToken: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scopes: string[];
};

function grantsPlan(scopes: string[] | undefined): scopes is string[] {
  return !!scopes?.includes(planScope) && scopes.includes('resource.invoke');
}

// Local credential files can outlive changes to the sign-in flow. Check
// the grant again before renewing a stored session or sending any requests.
export function validCredentials(value: unknown): value is Credentials {
  if (!value || typeof value !== 'object') return false;
  const saved = value as Record<string, unknown>;
  return (
    token(saved.clientId) &&
    issuedClient.test(saved.clientId) &&
    token(saved.subject) &&
    token(saved.accessToken) &&
    token(saved.idToken) &&
    (saved.refreshToken === undefined || token(saved.refreshToken)) &&
    (saved.email === undefined || typeof saved.email === 'string') &&
    Number.isSafeInteger(saved.expiresAt) &&
    Array.isArray(saved.scopes) &&
    saved.scopes.every(token) &&
    grantsPlan(saved.scopes)
  );
}

type Registration = {
  redirectUri: string;
  hostId: string;
  clientId?: string;
  subject?: string;
  idToken?: string;
  reconsent?: boolean;
};

export function prepareLogin({
  redirectUri,
  hostId,
  clientId,
  subject,
  idToken,
  reconsent,
}: Registration) {
  const redirect = new URL(redirectUri);
  const loopback =
    redirect.protocol === 'http:' && redirect.hostname === '127.0.0.1';
  if (
    !loopback ||
    redirect.username ||
    redirect.password ||
    redirect.hash ||
    !hostId.trim() ||
    (clientId !== undefined && !issuedClient.test(clientId))
  ) {
    throw new ChatGPTLoginError(chatAuthErrors.configuration);
  }

  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const verifier = randomBytes(64).toString('base64url');
  const url = new URL('/api/accounts/authorize', issuer);
  url.search = new URLSearchParams({
    client_id: clientId ?? dynamic,
    ext_agent_host_id: hostId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope: 'openid profile email offline_access resource.invoke ' + planScope,
    resource,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  }).toString();
  if (!clientId) url.searchParams.set('agent_name_hint', 'gt.page');
  else if (idToken) url.searchParams.set('id_token_hint', idToken);
  if (clientId && reconsent) url.searchParams.set('prompt', 'consent');

  return {
    url: url.href,
    state,
    nonce,
    verifier,
    redirectUri,
    clientId,
    subject,
    expiresAt: Date.now() + 10 * 60_000,
  };
}

type Pending = ReturnType<typeof prepareLogin>;

export async function finishLogin(
  pending: Pending,
  params: URLSearchParams,
  onRegistration?: (clientId: string) => Promise<void>
) {
  if (
    pending.expiresAt <= Date.now() ||
    ['state', 'code', 'client_id', 'iss'].some(
      (name) => params.getAll(name).length > 1
    ) ||
    params.get('state') !== pending.state ||
    (params.has('iss') && params.get('iss') !== issuer)
  )
    throw new ChatGPTLoginError(chatAuthErrors.verification);

  const code = params.get('code');
  if (params.get('error') === 'access_denied')
    throw new ChatGPTLoginError(chatAuthErrors.declined);
  if (params.has('error') || !token(code))
    throw new ChatGPTLoginError(chatAuthErrors.interrupted);
  const clientId = params.get('client_id') ?? pending.clientId;
  if (
    !clientId ||
    !issuedClient.test(clientId) ||
    (pending.clientId && clientId !== pending.clientId)
  )
    throw new ChatGPTLoginError(chatAuthErrors.registration);

  // A one-use code may expire. Keep the registration for the next sign-in.
  if (!pending.clientId) await onRegistration?.(clientId);
  return exchange(
    clientId,
    {
      grant_type: 'authorization_code',
      code,
      code_verifier: pending.verifier,
      redirect_uri: pending.redirectUri,
    },
    pending
  );
}

export async function refreshLogin(current: Credentials): Promise<Credentials> {
  if (!current.refreshToken)
    throw new ChatGPTRefreshError(chatAuthErrors.renew);
  return exchange(
    current.clientId,
    {
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    },
    current
  );
}

function token(value: unknown): value is string {
  return typeof value === 'string' && !!value && !/\s/.test(value);
}

const unusableRefresh = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
]);

function refreshRejected(data: unknown) {
  if (!data || typeof data !== 'object' || !('error' in data)) return false;
  const { error } = data;
  const code =
    error && typeof error === 'object' && 'code' in error ? error.code : error;
  return typeof code === 'string' && unusableRefresh.has(code);
}

async function exchange(
  clientId: string,
  grant: Record<string, string>,
  previous: Pending | Credentials
): Promise<Credentials> {
  const response = await fetch(oauth + 'token', {
    method: 'POST',
    headers: { accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ client_id: clientId, resource, ...grant }),
  });
  const current = 'accessToken' in previous ? previous : undefined;
  const data: unknown = await response.json().catch(() => null);
  if (response.status !== 200) {
    if (current && response.status < 500 && refreshRejected(data))
      throw new ChatGPTRefreshError(chatAuthErrors.renew);
    throw new ChatGPTLoginError(chatAuthErrors.exchange);
  }
  if (!data || typeof data !== 'object')
    throw new ChatGPTLoginError(chatAuthErrors.token);
  const {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: lifetime,
    id_token: idToken,
    token_type: type,
    scope,
  } = data as Record<string, unknown>;
  if (
    !token(accessToken) ||
    !token(type) ||
    type.toLowerCase() !== 'bearer' ||
    typeof lifetime !== 'number' ||
    !Number.isSafeInteger(lifetime) ||
    lifetime <= 0 ||
    (refreshToken !== undefined && !token(refreshToken))
  )
    throw new ChatGPTLoginError(chatAuthErrors.token);

  const scopes =
    typeof scope === 'string'
      ? scope.trim().split(/\s+/)
      : scope === undefined
        ? current?.scopes
        : undefined;
  if (!grantsPlan(scopes)) {
    if (current && typeof scope === 'string')
      throw new ChatGPTRefreshError(chatAuthErrors.plan);
    throw new ChatGPTLoginError(chatAuthErrors.plan);
  }

  const grantData = {
    accessToken,
    clientId,
    refreshToken: refreshToken ?? current?.refreshToken,
    scopes,
    expiresAt: Date.now() + lifetime * 1000,
  };
  if (current && idToken === undefined) return { ...current, ...grantData };
  if (!token(idToken)) throw new ChatGPTLoginError(chatAuthErrors.identity);
  const { payload } = await jwtVerify(idToken, keys, {
    issuer,
    audience: clientId,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'iat'],
    clockTolerance: 5,
  }).catch(() => {
    throw new ChatGPTLoginError(chatAuthErrors.identity);
  });
  if (
    !token(payload.sub) ||
    typeof payload.iat !== 'number' ||
    payload.iat > Date.now() / 1000 + 5 ||
    ('nonce' in previous && previous.nonce !== payload.nonce) ||
    (previous.subject !== undefined && previous.subject !== payload.sub) ||
    (payload.azp !== undefined && payload.azp !== clientId) ||
    (Array.isArray(payload.aud) &&
      payload.aud.length > 1 &&
      payload.azp !== clientId)
  )
    throw new ChatGPTLoginError(chatAuthErrors.identity);

  return {
    ...grantData,
    idToken,
    subject: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : current?.email,
  };
}

export async function revokeLogin(current: Credentials): Promise<boolean> {
  if (!current.refreshToken) return true;
  const body = new URLSearchParams({
    token: current.refreshToken,
    token_type_hint: 'refresh_token',
    client_id: current.clientId,
  });
  for (const delay of [0, 300, 900]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const response = await fetch(oauth + 'revoke', {
      method: 'POST',
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(4_000),
    }).catch(() => undefined);
    if (response && response.status < 500) return response.status === 200;
  }
  return false;
}

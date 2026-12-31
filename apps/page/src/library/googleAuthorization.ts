// Shared by the installed editor, its loopback handler and the browser page.
export const googleDriveScope = 'https://www.googleapis.com/auth/drive.file';
export type GoogleToken = { value: string; expires: number };
export type GoogleTask = { pick: boolean; id?: string; session?: GoogleToken };
export type GoogleResult = {
  id?: string;
  session?: GoogleToken;
  failure?: 'auth' | 'load' | 'file' | 'expired';
};

export function validToken(token: unknown): token is GoogleToken {
  return (
    !!token &&
    typeof token === 'object' &&
    'value' in token &&
    typeof token.value === 'string' &&
    /^[\x21-\x7e]{1,8192}$/.test(token.value) &&
    'expires' in token &&
    typeof token.expires === 'number' &&
    Number.isFinite(token.expires) &&
    token.expires > Date.now()
  );
}

export function validFile(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{1,1024}$/.test(id);
}

export function validResult(result: unknown): result is GoogleResult {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return false;
  const { id, session, failure } = result as Record<string, unknown>;
  return (
    (failure === undefined ||
      failure === 'auth' ||
      failure === 'load' ||
      failure === 'file' ||
      failure === 'expired') &&
    (session === undefined || validToken(session)) &&
    (id === undefined || (!!session && validFile(id)))
  );
}

// A browser tab may outlive the app. If another process binds the same port,
// it must not receive the Google credential when the sign-in popup returns.
// The app issues a fresh key on each successful, single-use claim.
export async function sealResult(key: JsonWebKey, result: GoogleResult) {
  const secret = await crypto.subtle.importKey('jwk', key, 'AES-GCM', false, [
    'encrypt',
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    secret,
    new TextEncoder().encode(JSON.stringify(result))
  );
  return { iv: Array.from(iv), data: Array.from(new Uint8Array(bytes)) };
}

export async function openResult(
  key: CryptoKey,
  input: Record<string, unknown>
): Promise<GoogleResult | undefined> {
  const { iv, data } = input;
  if (
    !Array.isArray(iv) ||
    iv.length !== 12 ||
    !Array.isArray(data) ||
    data.length > 16384
  )
    return;
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    new Uint8Array(data)
  );
  const result: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (validResult(result)) return result;
}

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  maxPangramLength,
  pangramChecksPerMinute,
  PangramError,
  type PangramRange,
  type PangramStatus,
} from '../../page/src/library/pangramProtocol.ts';
import { appOrigin } from '../../page/src/library/platform.ts';
import { connectionCallback } from '../../page/src/library/connectionPage.server.ts';
import {
  body,
  error,
  isLoopback,
  json,
} from '../../page/src/remix/local.server.ts';
import {
  begin,
  callbackUri,
  exchange,
  issuer,
  metadataUri,
  PangramRefreshError,
  refresh,
  register,
  revoke,
  validCredentials,
  type PangramCredentials,
} from './pangramAuth.ts';
import { checkPangram } from './pangramMcp.ts';
import { createRequestLimit } from './requestLimit.ts';
import { replaceFile, type CredentialStorage } from './secureStorage.ts';

type Account = PangramCredentials & { automatic?: string };
type Attempt = {
  controller: AbortController;
  expires: number;
  login?: ReturnType<typeof begin> & { clientId: string };
};

// Keep only digests and verified ranges in the main process, across renderer
// reloads. Cap both the number of documents and the size of each result.
const maxCachedChecks = 64;
const maxCachedRanges = 1024;
const cacheLifetime = 24 * 60 * 60 * 1000;

export function createPangram(
  { directory, safeStorage, keychainIdentity }: CredentialStorage,
  open: (url: string) => Promise<void>,
  listen: () => Promise<void>,
  check = checkPangram
) {
  const path = join(directory, 'pangram.enc');
  const clientFile = join(directory, 'pangram-client');
  const startup = join(directory, 'pangram.startup');
  const identity = 'active:' + (keychainIdentity ?? '');
  const calls = createRequestLimit(pangramChecksPerMinute);
  const cache = new Map<string, { ranges: PangramRange[]; expires: number }>();
  let pending: Attempt | undefined;
  let notice: PangramStatus['notice'];
  let scan:
    | { id: string; controller: AbortController; automatic: boolean }
    | undefined;
  let lifetime = new AbortController();

  // Avoid unlocking the keychain during status polling. A startup hint alone
  // cannot authorize a check. The encrypted grant must also have opted in.
  function enabled() {
    if (!existsSync(path) || !existsSync(startup)) return false;
    try {
      return readFileSync(startup, 'utf8') === identity;
    } catch {
      return false;
    }
  }

  function status() {
    return json({
      connected: existsSync(path),
      enabled: enabled(),
      pending: !!pending,
      notice,
    } satisfies PangramStatus);
  }

  function cancel() {
    pending?.controller.abort();
    pending = undefined;
  }
  function stop() {
    scan?.controller.abort();
    scan = undefined;
  }
  function close() {
    cancel();
    stop();
    lifetime.abort();
    lifetime = new AbortController();
    notice = undefined;
  }

  // A stop or logout can interrupt a scan. Let an in-flight refresh finish
  // first so the only copy of a rotated refresh token is never lost.
  let tail = Promise.resolve();
  function withAccount<T>(action: () => Promise<T>) {
    const next = tail.then(action);
    tail = next.then(
      () => {},
      () => {}
    );
    return next;
  }

  async function read(): Promise<Account> {
    if (!existsSync(path)) throw new PangramError('expired');
    try {
      const { result } = await safeStorage.decryptStringAsync(
        readFileSync(path)
      );
      const value: unknown = JSON.parse(result);
      if (validCredentials(value)) return value;
    } catch {
      // The OS may deny decryption. Never relay its error to the renderer.
    }
    throw new PangramError('storage');
  }
  async function save(account: Account, signal?: AbortSignal) {
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error();
      const encrypted = await safeStorage.encryptStringAsync(
        JSON.stringify(account)
      );
      signal?.throwIfAborted();
      replaceFile(path, encrypted);
    } catch {
      throw new PangramError('storage');
    }
  }

  function forgetChecks() {
    cache.clear();
    try {
      rmSync(startup, { force: true });
    } catch {
      // A stale hint must never block credential removal or revocation.
    }
  }

  function configure(enable: boolean, session: AbortSignal) {
    if (!enable && scan?.automatic) stop();
    return withAccount(async () => {
      const account = await read();
      await save(
        { ...account, automatic: enable ? identity : undefined },
        session
      );
      try {
        if (enable) replaceFile(startup, identity);
        else rmSync(startup, { force: true });
      } catch {
        throw new PangramError('storage');
      }
      notice = undefined;
      return status();
    });
  }

  async function login() {
    const attempt: Attempt = {
      controller: new AbortController(),
      expires: Date.now() + 600_000,
    };
    pending = attempt;
    notice = undefined;
    const { signal } = attempt.controller;
    try {
      await listen().catch(() => {
        throw new PangramError('listen');
      });
      signal.throwIfAborted();
      // Re-discover on sign-in so a cached dynamic registration can migrate.
      // Refreshes and revocations keep the ID from the encrypted grant.
      const cached = existsSync(clientFile)
        ? readFileSync(clientFile, 'utf8')
        : undefined;
      const clientId = await register(signal, cached);
      signal.throwIfAborted();
      if (clientId !== metadataUri && clientId !== cached)
        replaceFile(clientFile, clientId);
      attempt.login = { clientId, ...begin(clientId) };
      await open(attempt.login.url);
      return status();
    } catch (reason) {
      if (pending === attempt) cancel();
      throw reason instanceof PangramError ? reason : new PangramError('login');
    }
  }

  async function callback(request: Request) {
    const url = new URL(request.url);
    const params = url.searchParams;
    const attempt = pending;
    const auth = attempt?.login;
    if (
      request.method !== 'GET' ||
      url.origin + url.pathname !== callbackUri ||
      !isLoopback(request, url) ||
      !attempt ||
      !auth ||
      params.getAll('state').length !== 1 ||
      params.get('state') !== auth.state ||
      params.getAll('iss').length !== 1 ||
      params.get('iss') !== issuer
    )
      return error('expired', 403);

    // Claim the callback before the first await to prevent a replay.
    attempt.login = undefined;
    const { signal } = attempt.controller;
    let account: PangramCredentials | undefined;
    try {
      if (attempt.expires <= Date.now()) throw new PangramError('expired');
      const code = params.get('code');
      if (!code || params.getAll('code').length !== 1 || params.has('error'))
        throw new PangramError('login');
      account = await exchange(auth.clientId, auth.verifier, code, signal);
      const credentials = account;
      await withAccount(async () => {
        signal.throwIfAborted();
        forgetChecks();
        await save(credentials, signal);
      });
      return connectionCallback('pangram', true);
    } catch (reason) {
      if (account) void revoke(account).catch(() => {});
      if (attempt === pending)
        notice = reason instanceof PangramError ? reason.code : 'login';
      return connectionCallback('pangram', false);
    } finally {
      if (attempt === pending) pending = undefined;
    }
  }

  async function logout() {
    close();
    return withAccount(async () => {
      if (!existsSync(path)) return status();
      const account = await read().catch(() => undefined);
      try {
        forgetChecks();
        rmSync(path, { force: true });
      } catch {
        throw new PangramError('storage');
      }
      if (!account) notice = 'logout';
      else
        await revoke(account).catch(() => {
          notice = 'logout';
        });
      return status();
    });
  }

  async function run(
    id: string,
    text: string,
    request: AbortSignal,
    automatic: boolean
  ) {
    if (automatic && !enabled()) return error('access', 403);
    const key = createHash('sha256').update(text).digest('hex');
    const cached = cache.get(key);
    if (automatic && cached && cached.expires > performance.now()) {
      cache.delete(key);
      cache.set(key, cached);
      return json({ ranges: cached.ranges });
    }
    if (scan) return error('limit', 409);
    const controller = new AbortController();
    scan = { id, controller, automatic };
    let signal = AbortSignal.any([controller.signal, request]);
    try {
      await calls.wait(signal);
      signal = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
      const token = await withAccount(async () => {
        signal.throwIfAborted();
        const current = await read();
        signal.throwIfAborted();
        if (automatic && current.automatic !== identity) {
          forgetChecks();
          throw new PangramError('access');
        }
        if (current.expires > Date.now() + 60_000) return current.accessToken;
        try {
          const next = await refresh(current);
          await save({ ...next, automatic: current.automatic });
          return next.accessToken;
        } catch (reason) {
          if (!(reason instanceof PangramRefreshError)) throw reason;
          forgetChecks();
          rmSync(path, { force: true });
          notice = 'expired';
          throw new PangramError('expired');
        }
      });
      signal.throwIfAborted();
      notice = undefined;
      calls.record();
      const ranges = await check(token, text, signal);
      signal.throwIfAborted();
      cache.delete(key);
      if (ranges.length <= maxCachedRanges) {
        cache.set(key, { ranges, expires: performance.now() + cacheLifetime });
        if (cache.size > maxCachedChecks)
          cache.delete(cache.keys().next().value!);
      }
      return json({ ranges });
    } catch (reason) {
      // Don't ask for keychain access again on every edit after a denial.
      if (
        automatic &&
        reason instanceof PangramError &&
        reason.code === 'storage'
      ) {
        forgetChecks();
        notice = 'storage';
      }
      if (signal.aborted) return error('failed', 408);
      if (
        reason instanceof PangramError &&
        reason.code === 'expired' &&
        existsSync(path)
      )
        await logout();
      throw reason;
    } finally {
      if (scan?.controller === controller) scan = undefined;
    }
  }

  async function handle(request: Request) {
    const origin = request.headers.get('origin');
    if (
      request.method !== 'POST' ||
      request.url !== appOrigin + '/pangram' ||
      (origin !== null && origin !== appOrigin) ||
      request.headers.get('content-type') !== 'application/json'
    )
      return error('access', 403);
    const session = lifetime.signal;
    try {
      const input = await body(request, maxPangramLength * 6 + 1024).catch(
        () => undefined
      );
      if (session.aborted || request.signal.aborted)
        return error('failed', 408);
      if (!input) return error('invalid');
      const { action, requestId, text, automatic = false } = input;
      if (pending && pending.expires <= Date.now()) {
        cancel();
        notice = 'expired';
      }
      if (action === 'status') return status();
      if (action === 'cancel') {
        cancel();
        notice = undefined;
        return status();
      }
      if (action === 'logout') return await logout();
      if (pending) return error('login', 409);
      if (action === 'login') {
        if (existsSync(path)) return status();
        return await login();
      }
      if (action === 'enable' || action === 'disable')
        return await configure(action === 'enable', session);
      if (
        typeof requestId !== 'string' ||
        !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestId)
      )
        return error('invalid');
      if (action === 'stop') {
        if (scan?.id === requestId) stop();
        return json({});
      }
      if (
        action !== 'scan' ||
        typeof automatic !== 'boolean' ||
        typeof text !== 'string' ||
        text.length > maxPangramLength ||
        !text.trim() ||
        /[\0\p{Cs}]/u.test(text)
      )
        return error('invalid');
      return await run(requestId, text, request.signal, automatic);
    } catch (e) {
      return error(e instanceof PangramError ? e.code : 'failed', 502);
    }
  }

  return { handle, callback, close };
}

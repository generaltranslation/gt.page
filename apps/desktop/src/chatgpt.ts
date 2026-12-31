import { replaceFile, type CredentialStorage } from './secureStorage.ts';
import { createFixCache, type CachedFix } from './fixCache.ts';
import { createRequestLimit } from './requestLimit.ts';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { UserError, userMessage } from '../../page/src/editor/locale.ts';
import { builtInChecks } from '../../page/src/editor/checks.ts';
import { fixLimits } from '../../page/src/editor/fixLimits.ts';
import type { FixResult } from '../../page/src/editor/fixes.ts';
import * as prompts from '../../page/src/remix/prompts.server.ts';
import { chatGPTDefaults } from '../../page/src/library/chatgptDefaults.ts';
import type { ChatGPTStatus } from '../../page/src/library/chatgpt.ts';
import { appOrigin, companionOrigin } from '../../page/src/library/platform.ts';
import {
  ChatGPTLoginError,
  ChatGPTRefreshError,
  prepareLogin,
  finishLogin,
  refreshLogin,
  revokeLogin,
  validCredentials,
  type Credentials,
} from '../../page/src/remix/chatgpt-auth.server.ts';
import { connectionCallback } from '../../page/src/library/connectionPage.server.ts';
import {
  ChatGPTError,
  checkedFixIssue,
  defaultModel,
  listModels,
  suggestFixes,
} from '../../page/src/remix/chatgpt-edit.server.ts';
import { chatAuthErrors, chatErrors } from '../../page/src/remix/errors.ts';
import {
  body,
  error,
  isLoopback,
  json,
} from '../../page/src/remix/local.server.ts';

type Profile = {
  hostId: string;
  account?: Pick<Credentials, 'clientId' | 'subject' | 'email'>;
  registering?: string;
  reconsent?: boolean;
  active?: Credentials;
  // These persisted fields control suggested fixes independently of sign-in.
  model: string;
  enabled: boolean;
};
type Login = ReturnType<typeof prepareLogin>;
const callbackUri = companionOrigin + '/auth/callback';
const provider = {
  finishLogin,
  refreshLogin,
  revokeLogin,
  listModels,
  suggestFixes,
};
const storageError =
  'GT Page couldn’t access secure storage. Unlock your computer’s keychain and try again.';

function digest(parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

const fixVersion = digest([
  1,
  prompts.fixes,
  prompts.review,
  builtInChecks.map(({ id, description }) => [id, description]),
]);

// Automatic selection follows the configured family. Looking up a saved fix
// must work offline, even before we have refreshed the account's model list.
function fixScope({ hostId, active, model }: Profile) {
  return digest([
    fixVersion,
    hostId,
    active!.clientId,
    active!.subject,
    model || ['automatic', chatGPTDefaults.suggestedFixes],
  ]);
}

function fixKeys({ issues, config }: Record<string, unknown>, limit: number) {
  if (
    !Array.isArray(issues) ||
    !issues.length ||
    issues.length > limit ||
    typeof config !== 'string' ||
    !config ||
    config.length > 1024
  )
    throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
  return issues.map((value, id) => {
    const { type, text, before, after, review } = checkedFixIssue(value, id);
    // This local key is deliberately excluded from checkedFixIssue's model input.
    const { sentenceKey } = value;
    if (sentenceKey !== undefined && !Number.isSafeInteger(sentenceKey))
      throw new ChatGPTError(chatErrors.request, 400, 'invalid_request');
    return {
      key: digest([config, type, text, before, after, sentenceKey]),
      review,
    };
  });
}

function completedFixes(
  batch: ReturnType<typeof fixKeys>,
  results: FixResult[]
) {
  const entries: { key: string; fix: CachedFix }[] = [];
  for (const { id, approved, declined, original, replacement } of results) {
    const item = batch[id];
    if (!item) continue;
    const { key, review } = item;
    // A check can fail because of text beyond the cached excerpt. Such a
    // decline must not invalidate a good rewrite for the original paragraph.
    if (review?.problems.length) continue;
    if (replacement === null && !approved && (!review || declined))
      entries.push({ key, fix: { replacement: null } });
    else if (
      approved === true &&
      review &&
      !review.copiesContext &&
      review.original === original &&
      review.replacement === replacement
    )
      entries.push({ key, fix: { original, replacement } });
  }
  return entries;
}

async function readProfile(
  path: string,
  storage: CredentialStorage['safeStorage']
) {
  if (!existsSync(path))
    return { hostId: 'urn:uuid:' + randomUUID(), model: '', enabled: false };
  try {
    const { result } = await storage.decryptStringAsync(readFileSync(path));
    const data = JSON.parse(result) as Profile;
    const { hostId, model, enabled, account, active } = data;
    if (
      typeof hostId !== 'string' ||
      !hostId.startsWith('urn:uuid:') ||
      typeof model !== 'string' ||
      typeof enabled !== 'boolean' ||
      (account?.email !== undefined && typeof account.email !== 'string')
    )
      throw new Error();
    if (
      active !== undefined &&
      (!validCredentials(active) ||
        active.clientId !== account?.clientId ||
        active.subject !== account.subject)
    )
      return { ...data, active: undefined, enabled: false, reconsent: true };
    return data;
  } catch {
    throw new UserError(storageError);
  }
}

export function createChatGPT(
  { directory, safeStorage, keychainIdentity }: CredentialStorage,
  open: (url: string) => Promise<void>,
  listen: () => Promise<void>,
  api = provider
) {
  const path = join(directory, 'chatgpt.enc');
  const cache = createFixCache({ directory, safeStorage });
  const startup = join(directory, 'chatgpt.startup');
  const automatic = 'active:' + keychainIdentity;
  let profile: Profile | undefined;
  let pending: Login | undefined;
  let notice: string | undefined;
  let catalog: Awaited<ReturnType<typeof listModels>> | undefined;
  let lifetime = new AbortController();
  let work: { id: string; controller: AbortController } | undefined;
  const fixCalls = createRequestLimit(fixLimits.callsPerMinute);

  // A nonsecret hint can postpone decryption, never authorize sending text.
  // Keep existing profiles readable even by versions without the hint.
  function rememberStartup(current?: Profile) {
    if (!keychainIdentity) return;
    try {
      replaceFile(
        startup,
        current?.active ? (current.enabled ? automatic : 'paused') : 'off'
      );
    } catch {
      // Losing a preference must not prevent saving or revoking credentials.
    }
  }

  function deferredStatus() {
    if (!keychainIdentity || profile || !existsSync(path)) return;
    let hint = '';
    try {
      hint = readFileSync(startup, 'utf8');
    } catch {
      // Older profiles have no hint. Wait for the user to open ChatGPT.
    }
    if (hint === automatic) return;
    return json({
      deferred: true,
      connected: hint === 'paused' || hint.startsWith('active:'),
      enabled: false,
      pending: false,
      model: '',
    } satisfies ChatGPTStatus);
  }

  // Serializing profile changes also serializes refresh-token rotation.
  // Inference runs outside the queue so a settings change can interrupt it.
  let tail = Promise.resolve();
  function withProfile<T>(fn: (current: Profile) => Promise<T>) {
    const result = tail.then(async () => {
      if (!profile) {
        try {
          profile = await readProfile(path, safeStorage);
        } finally {
          // After a denial, don't ask again on the next launch.
          if (existsSync(path)) rememberStartup(profile);
        }
      }
      return fn(profile);
    });
    tail = result.then(
      () => {},
      () => {}
    );
    return result;
  }

  async function save(next: Profile, attempt?: Login) {
    try {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error();
      const encrypted = await safeStorage.encryptStringAsync(
        JSON.stringify(next)
      );
      if (attempt && pending !== attempt) return;
      replaceFile(path, encrypted);
      profile = next;
      rememberStartup(next);
    } catch {
      throw new UserError(storageError);
    }
  }

  function close() {
    pending = undefined;
    work?.controller.abort();
    work = undefined;
    lifetime.abort();
    lifetime = new AbortController();
    catalog = undefined;
  }

  function status(current: Profile) {
    const { active, account, enabled, model } = current;
    return json({
      connected: !!active,
      email: active?.email,
      savedEmail: active ? undefined : account?.email,
      pending: !!pending,
      enabled: !!active && enabled,
      model,
      notice,
    } satisfies ChatGPTStatus);
  }

  async function callback(request: Request) {
    const url = new URL(request.url);
    const params = url.searchParams;
    const attempt = pending;
    if (
      request.method !== 'GET' ||
      url.origin + url.pathname !== callbackUri ||
      !isLoopback(request, url) ||
      !attempt ||
      params.get('state') !== attempt.state ||
      params.getAll('state').length !== 1
    )
      return error(chatAuthErrors.expired);

    return withProfile(async (current) => {
      if (pending !== attempt) return error(chatAuthErrors.expired);
      try {
        const active = await api.finishLogin(
          attempt,
          params,
          async (clientId) => {
            // Even a failed code exchange should not register a second client.
            await save({ ...current, registering: clientId }, attempt);
          }
        );
        const { clientId, subject, email } = active;
        const model =
          current.account?.clientId === clientId ? current.model : '';
        await save(
          {
            hostId: current.hostId,
            account: { clientId, subject, email },
            active,
            model,
            // Signing in alone never authorizes sending writing for fixes.
            enabled: false,
          },
          attempt
        );
        if (pending !== attempt) {
          void api.revokeLogin(active).catch(() => {});
          return connectionCallback('chatgpt', false);
        }
        await cache.clear();
        return connectionCallback('chatgpt', true);
      } catch (e) {
        if (pending === attempt) {
          notice = userMessage(e, chatAuthErrors.verification);
          if (notice === chatAuthErrors.plan)
            await save({ ...profile!, reconsent: true }).catch(() => {});
        }
        return connectionCallback('chatgpt', false);
      } finally {
        if (pending === attempt) pending = undefined;
      }
    });
  }

  async function signOut(current: Profile, message?: string) {
    close();
    notice = message;
    profile = {
      ...current,
      active: undefined,
      enabled: false,
      reconsent: message === chatAuthErrors.plan,
    };
    await cache.clear();
    await save(profile);
  }

  // Call inside withProfile so features share one refresh-token rotation.
  // Each caller checks its own permissions before requesting a token.
  async function accessToken(current: Profile) {
    let active = current.active;
    if (!active) throw new ChatGPTLoginError(chatAuthErrors.disconnected);
    if (active.expiresAt <= Date.now() + 60_000) {
      try {
        active = await api.refreshLogin(active);
        await save({ ...current, active });
        catalog = undefined;
      } catch (e) {
        if (e instanceof ChatGPTRefreshError) await signOut(current, e.message);
        throw e;
      }
    }
    return active.accessToken;
  }

  async function inference(
    input: Record<string, unknown>,
    request: AbortSignal
  ) {
    const fixes = input.action === 'fixes';
    const id = input.requestId;
    const controller = new AbortController();
    if (fixes) {
      if (typeof id !== 'string' || !id || id.length > 128)
        return error(chatErrors.request);
      if (work) return error(chatErrors.pending, 409);
      work = { controller, id };
    }
    const cancellation = AbortSignal.any([
      lifetime.signal,
      request,
      controller.signal,
    ]);
    try {
      // Only one fixes request can own work. Wait outside the profile queue
      // before acquiring a token or starting the provider timeout.
      if (fixes) await fixCalls.wait(cancellation);
      const signal = AbortSignal.any([
        cancellation,
        AbortSignal.timeout(120_000),
      ]);
      const { token, model } = await withProfile(async (current) => {
        signal.throwIfAborted();
        if (fixes && !current.enabled)
          throw new ChatGPTLoginError(chatAuthErrors.disconnected);
        return { token: await accessToken(current), model: current.model };
      });
      try {
        signal.throwIfAborted();
        const models =
          (fixes && catalog) || (await api.listModels(token, signal));
        signal.throwIfAborted();
        const fallback = defaultModel(models, chatGPTDefaults.suggestedFixes);
        catalog = models;
        if (!fixes) return json({ models, defaultModel: fallback });
        if (model && !models.some((entry) => entry.id === model))
          return error(chatErrors.model);
        const batch =
          input.config === undefined
            ? undefined
            : fixKeys(input, fixLimits.batch);
        fixCalls.record();
        const result = await api.suggestFixes(
          token,
          model || fallback,
          input.issues,
          signal
        );
        signal.throwIfAborted();
        // Persist final decisions before the renderer can display them.
        // A pause, model switch or disconnect cancels in-flight requests.
        if (batch) {
          const entries = completedFixes(batch, result);
          if (entries.length)
            await withProfile(async (current) => {
              signal.throwIfAborted();
              if (current.active && current.enabled && current.model === model)
                await cache.put(fixScope(current), entries);
            });
          signal.throwIfAborted();
        }
        return json({ fixes: result });
      } catch (e) {
        if (e instanceof ChatGPTError && e.status === 401) {
          await withProfile(async (current) => {
            if (current.active?.accessToken === token)
              await signOut(current, chatAuthErrors.renew);
          });
        }
        throw e;
      }
    } finally {
      if (work?.controller === controller) work = undefined;
    }
  }

  async function handle(request: Request) {
    if (
      request.url !== appOrigin + '/chatgpt' ||
      request.method !== 'POST' ||
      request.headers.get('content-type') !== 'application/json'
    )
      return error(chatErrors.local, 403);
    const session = lifetime.signal;
    try {
      const input = await body(request).catch(() => undefined);
      session.throwIfAborted();
      request.signal.throwIfAborted();
      if (!input) return error(chatErrors.request);
      const { action, enabled, model } = input;
      if (action === 'stop') {
        if (work && input.requestId === work.id) {
          work.controller.abort();
          work = undefined;
        }
        return json({});
      }
      if (action === 'fixes' || action === 'models')
        return await inference(input, request.signal);
      if (action === 'status' && input.startup === true) {
        const deferred = deferredStatus();
        if (deferred) return deferred;
      }
      if (action === 'cancel') pending = undefined;
      return await withProfile(async (current) => {
        session.throwIfAborted();
        if (pending && pending.expiresAt <= Date.now()) {
          notice = chatAuthErrors.expired;
          pending = undefined;
        }
        if (action === 'status' || action === 'cancel') return status(current);
        if (pending) return error(chatAuthErrors.pending, 409);
        if (action === 'cachedFixes') {
          if (!current.active || !current.enabled)
            return error(chatAuthErrors.disconnected, 401);
          const batch = fixKeys(input, fixLimits.lookup);
          const saved = await cache.get(
            fixScope(current),
            batch.map(({ key }) => key)
          );
          const fixes: FixResult[] = [];
          saved.forEach((fix, id) => {
            if (fix)
              fixes.push({
                id,
                ...fix,
                ...(fix.replacement !== null && { approved: true }),
              });
          });
          return json({ fixes });
        }
        if (action === 'login') {
          if (
            current.active ||
            enabled !== undefined ||
            (input.newAccount !== undefined &&
              typeof input.newAccount !== 'boolean')
          )
            return error(chatErrors.request);
          await save(current);
          await listen().catch(() => {
            throw new UserError(chatAuthErrors.configuration);
          });
          session.throwIfAborted();
          notice = undefined;
          const account = input.newAccount ? undefined : current.account;
          pending = prepareLogin({
            redirectUri: callbackUri,
            hostId: current.hostId,
            clientId: account?.clientId ?? current.registering,
            subject: account?.subject,
            reconsent: current.reconsent,
          });
          try {
            await open(pending.url);
          } catch {
            pending = undefined;
            return error(chatAuthErrors.interrupted, 502);
          }
        } else if (action === 'logout') {
          const revoked = current.active
            ? api.revokeLogin(current.active).catch(() => false)
            : true;
          await signOut(current);
          if (!(await revoked)) notice = chatAuthErrors.revoke;
        } else if (action === 'settings') {
          if (!current.active) return error(chatAuthErrors.disconnected, 401);
          if (typeof enabled !== 'boolean' || typeof model !== 'string')
            return error(chatErrors.request);
          if (
            model &&
            model !== current.model &&
            !catalog?.some((entry) => entry.id === model)
          )
            return error(chatErrors.model);
          work?.controller.abort();
          work = undefined;
          await save({ ...current, model, enabled });
          if (!enabled || model !== current.model) await cache.clear();
        } else return error(chatErrors.action);
        return status(profile!);
      });
    } catch (e) {
      if (e instanceof ChatGPTLoginError) return error(e.message, 401);
      if (e instanceof ChatGPTError) return error(e.message, e.status);
      if (
        e instanceof Error &&
        (e.name === 'AbortError' || e.name === 'TimeoutError')
      )
        return error(chatErrors.stopped, 408);
      return error(userMessage(e, chatErrors.failed), 502);
    }
  }

  return { handle, callback, close };
}

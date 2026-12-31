import { UserError } from '../editor/locale.ts';
import { googleErrors } from './errors.ts';
import { isDesktop } from './platform.ts';
import {
  googleDriveScope,
  validFile,
  validResult,
  type GoogleResult,
  type GoogleTask,
  type GoogleToken,
} from './googleAuthorization.ts';

// Public OAuth identifier for the GT Page project. A different Picker
// project must use its own registration, even in a desktop build.
const googleProject = '282157146365';
const desktopRegistration =
  '282157146365-lnt9j1aoo4tbol1qgrj64lun3tf0qv9o.apps.googleusercontent.com';

const mime = 'application/vnd.google-apps.document';
const docs = 'https://docs.googleapis.com/v1/documents';
const drive = 'https://www.googleapis.com/drive/v3/files';

export type GoogleErrorCode = keyof typeof googleErrors;
export type RecentGoogleDoc = { id: string; title: string; modified?: number };
export class GoogleError extends UserError {
  readonly code: GoogleErrorCode;
  constructor(code: GoogleErrorCode) {
    super(googleErrors[code]);
    this.name = 'GoogleError';
    this.code = code;
  }
}

type Message = {
  id: string;
  author: string;
  mine: boolean;
  text: string;
  createdTime: string;
};
export type GoogleComment = Message & {
  quote: string;
  resolved: boolean;
  replies: Message[];
};
const messageFields = 'id,author(displayName,me),content,createdTime,deleted';
const threadFields =
  messageFields +
  ',quotedFileContent(value),resolved,replies(' +
  messageFields +
  ')';
type Write =
  | { method: 'POST' | 'PATCH'; body: object }
  | { method: 'DELETE'; body?: never };
type Config = {
  clientId: string;
  desktopClientId?: string;
  apiKey: string;
  appId: string;
};
type Token = {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
};
type OAuth = {
  initTokenClient(options: {
    client_id: string;
    scope: string;
    prompt: 'select_account';
    include_granted_scopes: boolean;
    callback: (result: Token) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestAccessToken(): void };
  hasGrantedAllScopes(result: Token, permission: string): boolean;
  revoke(token: string, done: (result: { successful: boolean }) => void): void;
};
type PickerResponse = {
  action: string;
  docs?: { id?: string; mimeType?: string }[];
};
type PickerBuilder = {
  addView(view: unknown): PickerBuilder;
  setOAuthToken(value: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setAppId(id: string): PickerBuilder;
  setCallback(callback: (data: PickerResponse) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void; dispose(): void };
};
type DocsView = {
  setMimeTypes(value: string): DocsView;
  setFileIds(value: string): DocsView;
};
type Picker = {
  Action: { PICKED: string; CANCEL: string; ERROR: string };
  DocsView: new () => DocsView;
  PickerBuilder: new () => PickerBuilder;
};

const sdk = globalThis as typeof globalThis & {
  google?: { accounts?: { oauth2?: OAuth }; picker?: Picker };
  gapi?: {
    load(name: string, options: { callback(): void; onerror(): void }): void;
  };
};

// A blocked script or closed popup must leave the user able to try again.
function fromCallback<T>(
  code: GoogleErrorCode,
  start: (done: (value: T) => void, fail: () => void) => void,
  timeout = 15000,
  signal?: AbortSignal
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  let cancel: (() => void) | undefined;
  return new Promise<T>((resolve, reject) => {
    if (signal) {
      signal.throwIfAborted();
      cancel = () => reject(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
    }
    const fail = () => reject(new GoogleError(code));
    timer = setTimeout(fail, timeout);
    try {
      start(resolve, fail);
    } catch {
      fail();
    }
  }).finally(() => {
    clearTimeout(timer);
    if (cancel) signal?.removeEventListener('abort', cancel);
  });
}

async function script(src: string) {
  const element = document.createElement('script');
  element.src = src;
  element.async = true;
  await fromCallback<void>('load', (done, fail) => {
    element.onload = () => done();
    element.onerror = fail;
    document.head.append(element);
  }).finally(() => element.remove());
}

async function loadPicker() {
  if (!sdk.google?.picker) {
    if (!sdk.gapi) await script('https://apis.google.com/js/api.js');
    await fromCallback<void>('load', (callback, onerror) => {
      if (!sdk.gapi) return onerror();
      sdk.gapi.load('picker', { callback, onerror });
    });
  }
  if (!sdk.google?.picker) throw new GoogleError('load');
  return sdk.google.picker;
}

function resourceId(id: string) {
  // Docs comment and reply IDs can have dotted prefixes such as "doco.".
  if (!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(id))
    throw new GoogleError('file');
  return id;
}

function commentUrl(id: string, threadId: string, replyId?: string) {
  const thread =
    drive + '/' + resourceId(id) + '/comments/' + resourceId(threadId);
  return replyId === undefined
    ? thread
    : thread + '/replies/' + resourceId(replyId);
}

function documentTitle(value: string) {
  const title = value.trim();
  if (!title) throw new GoogleError('invalid');
  return title;
}

function commentContent(value: string) {
  if (!value.trim()) throw new GoogleError('invalid');
  return value;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function message(item: Record<string, unknown>): Message {
  const author = object(item.author);
  return {
    id: text(item.id),
    author: text(author.displayName),
    mine: author.me === true,
    text: text(item.content),
    createdTime: text(item.createdTime),
  };
}

function comment(item: Record<string, unknown>): GoogleComment {
  const replies = Array.isArray(item.replies) ? item.replies : [];
  return {
    ...message(item),
    quote: text(object(item.quotedFileContent).value),
    resolved: item.resolved === true,
    // Drive also records resolve and reopen actions as replies without text.
    replies: replies
      .map(object)
      .filter(
        (reply) =>
          !reply.deleted && text(reply.id) && text(reply.content).trim()
      )
      .map(message),
  };
}

// A generic 400 message may identify the stale revision only in a field error.
function revisionViolation(details: unknown) {
  if (!Array.isArray(details)) return false;
  for (const detail of details) {
    const fields = object(detail).fieldViolations;
    if (!Array.isArray(fields)) continue;
    for (const entry of fields) {
      if (
        /(?:^|\.)(?:required|target)_?revision_?id$/i.test(
          text(object(entry).field)
        )
      )
        return true;
    }
  }
  return false;
}

function responseError(status: number, data: unknown) {
  const error = object(object(data).error);
  const reason = text(error.message);
  if (status === 401) return new GoogleError('expired');
  if (status === 429 || (status === 403 && /rate limit|quota/i.test(reason)))
    return new GoogleError('limit');
  if (status === 403) return new GoogleError('denied');
  if (status === 404) return new GoogleError('missing');
  if (
    status === 409 ||
    status === 412 ||
    (status === 400 &&
      (/revision/i.test(reason) || revisionViolation(error.details)))
  )
    return new GoogleError('conflict');
  return new GoogleError(status === 400 ? 'invalid' : 'unavailable');
}

async function desktopRequest(
  action: 'authorize' | 'revoke' | 'cancel',
  data:
    | (GoogleTask & { desktopClientId?: string; requestId: string })
    | { session: GoogleToken }
    | { requestId: string },
  signal?: AbortSignal
) {
  try {
    const response = await fetch('/google/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (response.ok) {
      const result: unknown = await response.json();
      if (validResult(result)) return result;
    }
  } catch {
    // Preserve cancellation if the browser request was interrupted.
  }
  signal?.throwIfAborted();
  throw new GoogleError(action === 'revoke' ? 'revoke' : 'browser');
}

export class GoogleClient {
  #config?: Config;
  #loading?: Promise<void>;
  #token?: GoogleToken;
  #generation = 0;
  #desktop: boolean;

  constructor(config?: Config, desktop = isDesktop) {
    this.#config = config;
    this.#desktop = desktop;
  }
  get #settings() {
    // Node's test runner does not inject Vite's public environment.
    const env = import.meta.env as Record<string, string> | undefined;
    if (this.#config) return this.#config;
    const appId = env?.VITE_GOOGLE_APP_ID ?? '';
    const clientId = env?.VITE_GOOGLE_CLIENT_ID ?? '';
    const useDefault =
      this.#desktop &&
      (!appId || appId === googleProject) &&
      (!clientId || clientId.startsWith(googleProject + '-'));
    return {
      clientId,
      desktopClientId:
        env?.VITE_GOOGLE_DESKTOP_CLIENT_ID ||
        (useDefault ? desktopRegistration : undefined),
      appId,
      apiKey: env?.VITE_GOOGLE_API_KEY ?? '',
    };
  }
  get configured() {
    const { clientId, desktopClientId, apiKey, appId } = this.#settings;
    if (this.#desktop && desktopClientId) return true;
    return !!(apiKey && appId && clientId);
  }
  get connected() {
    return !!this.#token && this.#token.expires > Date.now();
  }

  async prepare() {
    if (!this.configured) throw new GoogleError('setup');
    if (this.#desktop) return;
    if (sdk.google?.accounts?.oauth2) return;
    this.#loading ??= script('https://accounts.google.com/gsi/client').finally(
      () => {
        this.#loading = undefined;
      }
    );
    await this.#loading;
  }

  // Only the single-use system browser page calls this method. It creates a
  // temporary web client so it cannot expose an editor client's credentials.
  static async authorizeBrowser(
    task: GoogleTask,
    signal: AbortSignal
  ): Promise<GoogleResult> {
    const browser = new GoogleClient(undefined, false);
    browser.#token = task.session;
    if (!(await browser.connect(signal))) return {};
    const id = task.pick ? await browser.pick(signal, task.id) : undefined;
    return { id, session: browser.#session() };
  }

  async #authorize(pick: boolean, signal?: AbortSignal, id?: string) {
    signal?.throwIfAborted();
    const { apiKey, appId } = this.#settings;
    if (!this.configured || (pick && (!apiKey || !appId)))
      throw new GoogleError('setup');
    const attempt = ++this.#generation;
    const session = this.connected ? this.#token : undefined;
    const desktopClientId = session
      ? undefined
      : this.#settings.desktopClientId || undefined;
    // Electron may close the renderer fetch without aborting the main
    // process request. Invalidate only this browser invitation on cancel.
    const requestId = crypto.randomUUID();
    const cancel = () => {
      void desktopRequest('cancel', { requestId }).catch(() => {});
    };
    signal?.addEventListener('abort', cancel, { once: true });
    const result = await desktopRequest(
      'authorize',
      { pick, id, session, desktopClientId, requestId },
      signal
    ).finally(() => signal?.removeEventListener('abort', cancel));
    signal?.throwIfAborted();
    if (attempt !== this.#generation) throw new GoogleError('auth');
    if (result.failure) throw new GoogleError(result.failure);
    if (result.session) this.#token = result.session;
    return result;
  }

  async connect(signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    if (this.connected) return true;
    if (this.#desktop) return !!(await this.#authorize(false, signal)).session;
    if (!this.configured) throw new GoogleError('setup');
    const attempt = ++this.#generation;
    // Keep requestAccessToken in the click handler when the SDK is ready.
    if (!sdk.google?.accounts?.oauth2) await this.prepare();
    const oauth = sdk.google?.accounts?.oauth2;
    if (!oauth) throw new GoogleError('load');
    signal?.throwIfAborted();
    if (attempt !== this.#generation) throw new GoogleError('auth');
    const session = await fromCallback<GoogleToken | 'blocked' | undefined>(
      'auth',
      (done, fail) => {
        const client = oauth.initTokenClient({
          client_id: this.#settings.clientId,
          scope: googleDriveScope,
          prompt: 'select_account',
          include_granted_scopes: false,
          callback(result) {
            const seconds = Number(result.expires_in);
            if (
              result.error ||
              !result.access_token ||
              !Number.isFinite(seconds) ||
              seconds <= 0 ||
              !oauth.hasGrantedAllScopes(result, googleDriveScope)
            )
              return fail();
            done({
              value: result.access_token,
              expires: Date.now() + seconds * 1000,
            });
          },
          error_callback: (error) => {
            if (error.type === 'popup_closed') done(undefined);
            else if (error.type === 'popup_failed_to_open') done('blocked');
            else fail();
          },
        });
        client.requestAccessToken();
      },
      180000,
      signal
    );
    signal?.throwIfAborted();
    if (attempt !== this.#generation) throw new GoogleError('auth');
    if (session === 'blocked') throw new GoogleError('popup');
    this.#token = session;
    return !!session;
  }

  async disconnect() {
    this.#generation++;
    const token = this.#token;
    this.#token = undefined;
    if (!token) return;
    if (this.#desktop) {
      await desktopRequest('revoke', { session: token });
      return;
    }
    const oauth = sdk.google?.accounts?.oauth2;
    if (!oauth) throw new GoogleError('revoke');
    await fromCallback<void>('revoke', (done, fail) => {
      oauth.revoke(token.value, (result) =>
        result.successful ? done() : fail()
      );
    });
  }

  #session() {
    if (!this.#token || !this.connected) throw new GoogleError('expired');
    return this.#token;
  }

  // Pass a file ID to offer only that file, when a link already names it.
  async pick(signal?: AbortSignal, id?: string): Promise<string | undefined> {
    if (this.#desktop) return (await this.#authorize(true, signal, id)).id;
    if (!(await this.connect(signal))) return;
    const token = this.#session();
    const api = await loadPicker();
    signal?.throwIfAborted();
    if (token !== this.#session()) throw new GoogleError('expired');
    const { appId, apiKey } = this.#settings;
    const result = await new Promise<PickerResponse>((resolve, reject) => {
      try {
        const view = new api.DocsView().setMimeTypes(mime);
        const picker = new api.PickerBuilder()
          .addView(id ? view.setFileIds(id) : view)
          .setAppId(appId)
          .setDeveloperKey(apiKey)
          .setOAuthToken(token.value)
          .setCallback((data) => {
            if (
              data.action !== api.Action.PICKED &&
              data.action !== api.Action.CANCEL &&
              data.action !== api.Action.ERROR
            )
              return;
            signal?.removeEventListener('abort', cancel);
            resolve(data);
            picker.dispose();
          })
          .build();
        function cancel() {
          picker.dispose();
          reject(signal?.reason);
        }
        signal?.addEventListener('abort', cancel, { once: true });
        picker.setVisible(true);
      } catch {
        reject(new GoogleError('load'));
      }
    });
    if (result.action === api.Action.CANCEL) return;
    if (result.action === api.Action.ERROR) throw new GoogleError('load');
    if (token !== this.#session()) throw new GoogleError('expired');
    const file = result.docs?.[0];
    if (!file?.id || file.mimeType !== mime) throw new GoogleError('file');
    return resourceId(file.id);
  }

  async #request(url: string, write?: Write): Promise<Record<string, unknown>> {
    const session = this.#session();
    try {
      const body = write?.body;
      const headers = new Headers({ Authorization: 'Bearer ' + session.value });
      if (body) headers.set('Content-Type', 'application/json');
      const response = await fetch(url, {
        method: write?.method ?? 'GET',
        headers,
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      });
      const data: unknown = await response.json().catch(() => null);
      if (this.#token !== session) throw new GoogleError('expired');
      if (response.status === 401) this.#token = undefined;
      if (!response.ok) throw responseError(response.status, data);
      if (write?.method === 'DELETE') return {};
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new GoogleError('unavailable');
      return object(data);
    } catch (error) {
      if (error instanceof GoogleError) throw error;
      throw new GoogleError('unavailable');
    }
  }

  async create(title: string): Promise<string> {
    const { documentId } = await this.#request(docs + '?fields=documentId', {
      method: 'POST',
      body: { title: documentTitle(title) },
    });
    if (!validFile(documentId)) throw new GoogleError('unavailable');
    return documentId;
  }

  async rename(id: string, title: string): Promise<void> {
    const data = await this.#request(
      drive + '/' + resourceId(id) + '?supportsAllDrives=true&fields=id',
      { method: 'PATCH', body: { name: documentTitle(title) } }
    );
    if (data.id !== id) throw new GoogleError('unavailable');
  }

  // The drive.file grant limits this list to files created or chosen with
  // GT Page. Drive can return partial or empty pages before the last page.
  async recent() {
    const limit = 20;
    const params = new URLSearchParams({
      q: "mimeType = '" + mime + "' and trashed = false",
      orderBy: 'modifiedTime desc',
      spaces: 'drive',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
      pageSize: String(limit),
      fields: 'nextPageToken,files(id,name,modifiedTime)',
    });
    const files: RecentGoogleDoc[] = [];
    const seen = new Set<string>();
    for (;;) {
      const page = await this.#request(drive + '?' + params.toString());
      const entries = Array.isArray(page.files) ? page.files : [];
      for (const entry of entries) {
        const { id, name, modifiedTime } = object(entry);
        if (
          validFile(id) &&
          typeof name === 'string' &&
          name.trim() &&
          !files.some((file) => file.id === id)
        ) {
          const modified = Date.parse(text(modifiedTime));
          files.push({
            id,
            title: name,
            ...(Number.isFinite(modified) && { modified }),
          });
        }
        if (files.length === limit) return files;
      }
      const next = text(page.nextPageToken);
      if (!next) return files;
      if (seen.has(next)) throw new GoogleError('unavailable');
      seen.add(next);
      params.set('pageToken', next);
    }
  }

  async get(id: string): Promise<unknown> {
    const url = docs + '/' + resourceId(id) + '?includeTabsContent=true';
    const inline = url + '&suggestionsViewMode=SUGGESTIONS_INLINE';
    try {
      return await this.#request(
        inline + '&commentsViewMode=COMMENTS_VIEW_MODE_INCLUDED'
      );
    } catch (error) {
      if (!canFallback(error)) throw error;
    }
    // Some accounts lack embedded comments. Keep inline suggestion indices
    // wherever possible, even when Drive must supply the comment threads.
    try {
      return await this.#request(inline);
    } catch (error) {
      if (!canFallback(error)) throw error;
    }
    // A viewer may only have access to a preview. Its indices are unsafe for edits.
    const preview = await this.#request(url);
    delete preview.revisionId;
    return preview;
  }

  async revision(id: string) {
    const data = await this.#request(
      docs + '/' + resourceId(id) + '?fields=revisionId'
    );
    return text(data.revisionId);
  }

  async metadata(id: string) {
    const fields =
      'mimeType,trashed,version,capabilities(canEdit,canModifyContent,canCopy,canDownload,canComment,canRename)';
    const data = await this.#request(
      drive + '/' + resourceId(id) + '?supportsAllDrives=true&fields=' + fields
    );
    if (data.trashed) throw new GoogleError('missing');
    if (data.mimeType !== mime) throw new GoogleError('file');
    const caps = object(data.capabilities);
    return {
      canEdit: caps.canEdit === true && caps.canModifyContent === true,
      canCopy: caps.canCopy === true && caps.canDownload === true,
      canComment: caps.canComment === true,
      ...(caps.canRename === true && { canRename: true }),
      version: text(data.version),
    };
  }

  async comments(id: string) {
    const result: GoogleComment[] = [];
    const params = new URLSearchParams({
      fields: 'nextPageToken,comments(' + threadFields + ')',
      pageSize: '100',
    });
    const url = drive + '/' + resourceId(id) + '/comments?';
    for (;;) {
      const data = await this.#request(url + params.toString());
      const items = Array.isArray(data.comments) ? data.comments : [];
      for (const item of items.map(object)) {
        if (!item.deleted && text(item.id)) result.push(comment(item));
      }
      const next = text(data.nextPageToken);
      if (!next) return result;
      if (next === params.get('pageToken'))
        throw new GoogleError('unavailable');
      params.set('pageToken', next);
    }
  }

  // Drive can quote text but cannot attach a comment to a native Docs range.
  async createComment(id: string, value: string, quote?: string) {
    const data = await this.#request(
      drive + '/' + resourceId(id) + '/comments?fields=' + threadFields,
      {
        method: 'POST',
        body: {
          content: commentContent(value),
          quotedFileContent: quote
            ? { mimeType: 'text/plain', value: quote }
            : undefined,
        },
      }
    );
    if (!text(data.id)) throw new GoogleError('unavailable');
    return comment(data);
  }

  async reply(id: string, threadId: string, value: string) {
    await this.#request(commentUrl(id, threadId) + '/replies?fields=id', {
      method: 'POST',
      body: { content: commentContent(value) },
    });
  }

  async setResolved(id: string, threadId: string, resolved: boolean) {
    await this.#request(commentUrl(id, threadId) + '/replies?fields=id', {
      method: 'POST',
      body: { action: resolved ? 'resolve' : 'reopen' },
    });
  }

  async editComment(
    id: string,
    threadId: string,
    value: string,
    replyId?: string
  ) {
    await this.#request(commentUrl(id, threadId, replyId) + '?fields=id', {
      method: 'PATCH',
      body: { content: commentContent(value) },
    });
  }

  async deleteComment(id: string, threadId: string, replyId?: string) {
    await this.#request(commentUrl(id, threadId, replyId), {
      method: 'DELETE',
    });
  }

  async insertComment(
    id: string,
    revisionId: string,
    range: { tabId: string; startIndex: number; endIndex: number },
    value: string
  ) {
    const { tabId, startIndex, endIndex } = range;
    if (
      !tabId ||
      !Number.isSafeInteger(startIndex) ||
      !Number.isSafeInteger(endIndex) ||
      startIndex < 1 ||
      endIndex <= startIndex ||
      new TextEncoder().encode(value).length > 2048
    )
      throw new GoogleError('invalid');
    const data = await this.#batchUpdate(id, revisionId, [
      {
        insertComment: {
          content: commentContent(value),
          range: { tabId, startIndex, endIndex },
        },
      },
    ]);
    // Docs can report a successful HTTP write while failing to save the thread.
    const reply = Array.isArray(data.replies) ? object(data.replies[0]) : {};
    const thread = object(object(reply.insertComment).commentThread);
    const commentId = text(thread.commentId);
    if (data.commentUpdateState !== 'ALL_SAVED' || !commentId)
      throw new GoogleError('unavailable');
    return commentId;
  }

  async #batchUpdate(
    id: string,
    revisionId: string,
    requests: object[],
    collaborative = false
  ): Promise<Record<string, unknown>> {
    if (!revisionId.trim()) throw new GoogleError('conflict');
    if (!requests.length) return {};
    const writeControl = collaborative
      ? { targetRevisionId: revisionId }
      : { requiredRevisionId: revisionId };
    return this.#request(docs + '/' + resourceId(id) + ':batchUpdate', {
      method: 'POST',
      body: { requests, writeControl },
    });
  }

  async save(
    id: string,
    revisionId: string,
    requests: object[],
    collaborative = false
  ): Promise<string | undefined> {
    const result = await this.#batchUpdate(
      id,
      revisionId,
      requests,
      collaborative
    );
    // Only requiredRevisionId identifies the post-write revision. If Docs
    // omits it or echoes a target, the session needs a fresh snapshot.
    if (result.documentId !== undefined && result.documentId !== id) return;
    const revision = text(object(result.writeControl).requiredRevisionId);
    return revision.trim() ? revision : undefined;
  }
}

function canFallback(error: unknown) {
  return (
    error instanceof GoogleError &&
    (error.code === 'invalid' || error.code === 'denied')
  );
}

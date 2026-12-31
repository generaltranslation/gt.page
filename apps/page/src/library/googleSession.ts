import type { DocumentContent } from '../editor/schema.ts';
import { GoogleError, type GoogleClient } from './googleClient.ts';
import { readGoogleDocument } from './googleRead.ts';
import type { GoogleDocument, GoogleTab } from './googleTypes.ts';
import { mergeGoogleContent } from './googleMerge.ts';
import { googleBatch, googleRequests } from './googleWrite.ts';
import { googleErrorMessage } from './errors.ts';
import { google } from './messages.en-US.ts';

type Client = Pick<
  GoogleClient,
  'get' | 'metadata' | 'revision' | 'save' | 'rename'
>;

type PendingWrite = {
  sent: DocumentContent;
  confirmed: boolean;
  revision?: string;
};

export type LinkedFile = {
  doc: GoogleDocument;
  tab: GoogleTab;
  metadata: Awaited<ReturnType<Client['metadata']>>;
  smallSnapshot?: boolean;
  draft?: DocumentContent;
  // The last external update applied to the editor. Local keystrokes must
  // not trigger a replacement transaction on every render.
  merged?: DocumentContent;
  conflict?: boolean;
  pendingWrite?: PendingWrite;
  // A timed-out request could still land after a read of the old revision.
  strictRetry?: boolean;
};
type Snapshot = {
  file?: LinkedFile;
  saving?: boolean;
  error?: string;
  offline?: string;
};
export function canEdit(file: LinkedFile) {
  return !!file.doc.revisionId && file.metadata.canEdit;
}

function sameContent(a: DocumentContent, b: DocumentContent) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

// A matching acknowledgement proves these are Google's own normalized
// styles. Check the entire text and object layout before using its indices.
function sameLayout(a: DocumentContent, b: DocumentContent) {
  function layout(node: DocumentContent): unknown {
    const children: unknown[] = [];
    for (const child of node.content ?? []) {
      if (
        child.type !== 'text' ||
        child.marks?.some((m) => m.type.startsWith('google_'))
      ) {
        children.push(layout(child));
        continue;
      }
      const last = children.at(-1);
      if (typeof last === 'string')
        children[children.length - 1] = last + child.text;
      else children.push(child.text);
    }
    const attrs =
      node.type === 'google_image'
        ? { ...node.attrs, src: undefined }
        : node.attrs;
    return [
      node.type,
      node.text,
      attrs,
      node.marks?.filter((m) => m.type.startsWith('google_')),
      children,
    ];
  }
  return JSON.stringify(layout(a)) === JSON.stringify(layout(b));
}

// Rebase outstanding keystrokes on the latest Google indices. After a
// commit, only changes made since the submitted snapshot remain local.
function mergeDraft(
  current: LinkedFile,
  incoming: LinkedFile,
  options: {
    submitted?: DocumentContent;
    allowTarget?: boolean;
    previous?: DocumentContent;
  } = {}
) {
  const { submitted, allowTarget } = options;
  if (
    current.conflict ||
    !current.draft ||
    !canEdit(incoming) ||
    incoming.tab.id !== current.tab.id
  )
    return;
  try {
    const draft = mergeGoogleContent(
      submitted ?? current.tab.content,
      current.draft,
      incoming.tab.content,
      current.pendingWrite?.confirmed === false,
      options.previous
    );
    if (!draft) return;
    if (draft === 'target') {
      // Keep the exact base used by the writer. The very next autosave
      // asks Docs to combine both rewrites using the actual edit history.
      const before = current.tab.paragraphs,
        after = incoming.tab.paragraphs;
      if (
        allowTarget &&
        !current.strictRetry &&
        before.length === after.length &&
        before.every(
          (p, i) =>
            p.protected === after[i]!.protected &&
            p.inTable === after[i]!.inTable
        ) &&
        googleBatch(current.tab, current.draft).inline
      )
        return { ...current, metadata: incoming.metadata };
      return;
    }
    // Validate both maps unless a successful write superseded the old map.
    if (!submitted) googleRequests(current.tab, current.draft);
    if (!googleRequests(incoming.tab, draft).length) return incoming;
    return { ...incoming, draft, merged: draft };
  } catch {
    // Preserve unsupported drafts and all protected Google ranges.
    return;
  }
}

// Keep the source, its index map and its revision together in memory. A poll
// can finish after typing, switching tabs, closing the file or starting a save.
export class GoogleSession {
  #client: Client;
  #state: Snapshot = {};
  #listeners = new Set<() => void>();
  #reading = 0;
  #opening = 0;
  #generation = 0;
  #retryAt = 0;
  #failures = 0;
  #lastRead = 0;
  #lastMetadata = 0;
  #nextProbe = 0;
  #readBudget = 0;
  #directUntil = 0;
  #writing?: Promise<void>;
  #nextWrite = 0;
  #firstEdit?: number;
  #lastEdit = 0;
  #previous?: { content: DocumentContent; time: number };
  get #typingBase() {
    return this.#previous && Date.now() - this.#previous.time < 3000
      ? this.#previous.content
      : undefined;
  }
  constructor(client: Client) {
    this.#client = client;
  }
  subscribe = (notify: () => void) => {
    this.#listeners.add(notify);
    return () => {
      this.#listeners.delete(notify);
    };
  };
  snapshot = () => this.#state;

  #set(state: Snapshot) {
    if (
      !state.file ||
      state.file.doc.id !== this.#state.file?.doc.id ||
      state.file.tab.id !== this.#state.file.tab.id
    )
      this.#previous = undefined;
    if (!state.file?.draft) this.#firstEdit = undefined;
    this.#state = state;
    for (const notify of this.#listeners) notify();
  }

  // Two windows can share the same Google account. Budget about 133 Docs
  // reads per minute each, allowing short bursts and immediate write receipts.
  // Only background polling waits. Account for both probes and full reads.
  #countRead() {
    this.#readBudget = Math.max(this.#readBudget, Date.now()) + 450;
  }

  get #pollAt() {
    return Math.max(this.#nextProbe, this.#readBudget - 8 * 450);
  }

  async #fetch(
    id: string,
    tabId?: string,
    metadata?: LinkedFile['metadata'],
    snapshot?: unknown
  ): Promise<LinkedFile> {
    const access = metadata ?? (await this.#client.metadata(id));
    if (!snapshot) this.#countRead();
    const data = snapshot ?? (await this.#client.get(id));
    const doc = readGoogleDocument(data);
    const tab = doc.tabs.find((t) => t.id === tabId) ?? doc.tabs[0];
    if (doc.id !== id || !tab) throw new GoogleError('invalidDocument');
    // Only repeat compact, single-request reads. Fallback views may cost
    // multiple requests, and a short document can have very large objects.
    const smallSnapshot =
      !!doc.revisionId &&
      typeof data === 'object' &&
      data !== null &&
      'commentsViewMode' in data &&
      data.commentsViewMode === 'COMMENTS_VIEW_MODE_INCLUDED' &&
      doc.tabs.every((t) => (t.paragraphs.at(-1)?.end ?? 0) < 40000) &&
      JSON.stringify(data).length < 256000;
    return { doc, tab, metadata: access, smallSnapshot };
  }

  #accept(file: LinkedFile) {
    this.#retryAt = this.#failures = 0;
    this.#lastRead = Date.now();
    if (file.doc.revisionId !== this.#state.file?.doc.revisionId)
      this.#directUntil = this.#lastRead + 3000;
    this.#set({ file });
  }

  #accessLost(error: unknown) {
    // Stop displaying a revoked file. If a draft needs recovery, keep it
    // in memory but suspend copying and editing until access is rechecked.
    const current = this.#state.file!;
    if (!current.draft) {
      this.#set({ error: googleErrorMessage(error) });
      return;
    }
    this.#lastMetadata = 0;
    this.#set({
      file: {
        ...current,
        metadata: {
          ...current.metadata,
          canCopy: false,
          canEdit: false,
          canComment: false,
          canRename: false,
        },
      },
      offline: googleErrorMessage(error),
    });
  }

  async open(id: string, tabId?: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (this.#state.file?.draft || this.#state.saving) return false;
    const generation = ++this.#generation;
    this.#opening = generation;
    try {
      const metadata = await this.#client.metadata(id);
      signal?.throwIfAborted();
      if (generation !== this.#generation) return false;
      const file = await this.#fetch(id, tabId, metadata);
      signal?.throwIfAborted();
      if (generation !== this.#generation || this.#state.file?.draft)
        return false;
      // A refresh may fall back after a tab was removed. A link explicitly
      // naming that tab must never start an editable session on a sibling.
      if (tabId !== undefined && file.tab.id !== tabId)
        throw new GoogleError('missingTab');
      this.#lastMetadata = Date.now();
      this.#nextProbe = 0;
      this.#accept(file);
      return true;
    } finally {
      if (this.#opening === generation) this.#opening = 0;
    }
  }

  close(discard = false) {
    if (this.#state.saving || (!discard && this.#state.file?.draft))
      return false;
    this.#generation++;
    this.#set({});
    return true;
  }

  // A title belongs to the Drive file, not to any individual Docs tab.
  // A poll started before the rename cannot replace its acknowledgement.
  async rename(id: string, title: string) {
    const { file, saving } = this.#state;
    if (!file || file.doc.id !== id || !file.metadata.canRename)
      throw new GoogleError('denied');
    if (saving || file.draft || file.pendingWrite || file.conflict)
      throw new GoogleError('conflict');
    this.#generation++;
    this.#set({ ...this.#state, saving: true });
    try {
      await this.#client.rename(id, title);
      const current = this.#state.file!;
      this.#set({
        ...this.#state,
        saving: false,
        file: { ...current, doc: { ...current.doc, title } },
      });
    } catch (error) {
      this.#set({ ...this.#state, saving: false });
      throw error;
    }
  }

  select(tabId: string) {
    const { file, saving } = this.#state;
    const tab = file?.doc.tabs.find((t) => t.id === tabId);
    if (!file || !tab || saving || file.draft || file.pendingWrite)
      return false;
    this.#generation++;
    this.#set({ ...this.#state, file: { ...file, tab, merged: undefined } });
    return true;
  }

  edit(content: DocumentContent) {
    const { file, saving } = this.#state;
    if (!file || !canEdit(file)) return;
    // Undoing all the way back to the original while a write is in flight
    // is another edit. The original may already have changed on the server.
    const changed =
      saving ||
      file.pendingWrite?.confirmed === false ||
      !sameContent(content, file.tab.content);
    this.#lastEdit = Date.now();
    this.#firstEdit ??= this.#lastEdit;
    if (!changed) this.#firstEdit = undefined;
    this.#set({
      ...this.#state,
      error: undefined,
      file: {
        ...file,
        draft: changed ? content : undefined,
        merged: changed ? file.merged : undefined,
        conflict: changed && file.conflict,
      },
    });
  }

  discard() {
    const { file, saving } = this.#state;
    if (!file || saving) return;
    this.#generation++;
    this.#set({
      file: {
        ...file,
        draft: undefined,
        merged: undefined,
        pendingWrite: undefined,
        conflict: false,
        tab: { ...file.tab, content: { ...file.tab.content } },
      },
    });
  }

  // Resolving a thread can change highlights without changing the revision.
  // Let the next poll read fresh anchors, respecting visibility and backoff.
  invalidateAnchors() {
    this.#lastRead = 0;
  }

  // Drive can lag by many seconds. Poll Docs directly, checking Drive
  // separately for permissions and viewers without a revision ID.
  async poll() {
    const file = this.#state.file;
    const now = Date.now();
    if (now < this.#pollAt) return this.#pollAt - now;
    const checkAccess =
      !file?.doc.revisionId || now - this.#lastMetadata >= 3000;
    if (file?.conflict && !checkAccess) return;
    await this.refresh(false, checkAccess);
    return this.#pollAt - now;
  }

  async refresh(force = false, checkAccess = true) {
    const { file, saving } = this.#state;
    if (
      !file ||
      saving ||
      this.#opening === this.#generation ||
      (!force && Date.now() < this.#retryAt)
    )
      return;
    if (!force && this.#reading === this.#generation) return;
    const generation = ++this.#generation;
    this.#reading = generation;
    const start = Date.now();
    try {
      const probe =
        !force &&
        !file.pendingWrite &&
        !file.conflict &&
        start - this.#lastRead < (file.doc.revisionId ? 60000 : 10000);
      // A few seconds of direct reads after opening or receiving an edit
      // save a network round trip during a burst. Idle files use tiny probes.
      const direct = probe && file.smallSnapshot && start < this.#directUntil;
      if (direct || (probe && file.doc.revisionId)) this.#countRead();
      const [metadata, result] = await Promise.all([
        checkAccess ? this.#client.metadata(file.doc.id) : file.metadata,
        direct
          ? this.#client.get(file.doc.id)
          : probe && file.doc.revisionId
            ? this.#client.revision(file.doc.id)
            : undefined,
      ]);
      if (generation !== this.#generation) return;
      const revision =
        direct && result && typeof result === 'object' && 'revisionId' in result
          ? result.revisionId
          : result;
      if (checkAccess) this.#lastMetadata = start;
      const same =
        (!checkAccess || metadata.version) &&
        metadata.version === file.metadata.version &&
        metadata.canEdit === file.metadata.canEdit &&
        metadata.canRename === file.metadata.canRename &&
        metadata.canComment === file.metadata.canComment &&
        metadata.canCopy === file.metadata.canCopy;
      if (
        (probe && revision === file.doc.revisionId && same) ||
        (file.conflict && !force && this.#state.file?.conflict)
      ) {
        this.#failures = 0;
        if (this.#state.offline || !same)
          this.#set({
            ...this.#state,
            offline: undefined,
            file: { ...this.#state.file!, metadata },
          });
        return;
      }
      // A changed revision takes two reads. Space those pairs out so even
      // continuous edits leave room in Google's 300 reads/minute user quota.
      if (probe && file.doc.revisionId && !direct)
        this.#nextProbe = start + 500;
      const incoming = await this.#fetch(
        file.doc.id,
        file.tab.id,
        metadata,
        direct ? result : undefined
      );
      if (generation !== this.#generation) return;
      const current = this.#state.file!;
      if (current.pendingWrite) this.#settle(current.pendingWrite, incoming);
      else if (!current.draft) this.#accept(incoming);
      else {
        const conflict =
          current.conflict ||
          incoming.doc.revisionId !== current.doc.revisionId;
        if (conflict) {
          const merged = mergeDraft(current, incoming, {
            allowTarget: true,
            previous: this.#typingBase,
          });
          if (merged) return this.#accept(merged);
        }
        this.#lastRead = conflict ? 0 : Date.now();
        this.#set({
          ...this.#state,
          offline: undefined,
          file: { ...current, metadata, conflict },
        });
      }
    } catch (error) {
      if (generation !== this.#generation) return;
      this.#failures++;
      const limited = error instanceof GoogleError && error.code === 'limit';
      this.#retryAt =
        Date.now() +
        (limited ? 60000 : Math.min(60000, 3000 * 2 ** this.#failures));
      if (
        error instanceof GoogleError &&
        (error.code === 'denied' || error.code === 'missing')
      )
        this.#accessLost(error);
      else this.#set({ ...this.#state, offline: googleErrorMessage(error) });
    } finally {
      if (generation === this.#reading) this.#reading = 0;
    }
  }

  // Listen only while this file is connected. A short pause sends a small
  // edit quickly. The deadline also commits text during continuous typing.
  autosave() {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      const { file, saving, error, offline } = this.#state;
      if (
        !file?.draft ||
        saving ||
        error ||
        offline ||
        file.conflict ||
        file.pendingWrite ||
        !canEdit(file)
      )
        return;
      const due = Math.min(
        this.#lastEdit + 300,
        (this.#firstEdit ?? this.#lastEdit) + 850
      );
      const delay = Math.max(due, this.#nextWrite) - Date.now();
      timer = setTimeout(() => void this.save(), Math.max(0, delay));
    };
    const unsubscribe = this.subscribe(schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }

  // Navigation and the save shortcut can request a flush while the previous
  // batch is still being acknowledged. Never start two writes in parallel.
  async flush() {
    const target = this.#state.file;
    if (!target) return true;
    if (this.#writing) await this.#writing;
    const matches = () =>
      this.#state.file?.doc.id === target.doc.id &&
      this.#state.file.tab.id === target.tab.id;
    if (!matches()) return false;
    if (this.#state.file?.draft && !this.#state.offline && !this.#state.error)
      await this.save();
    return matches() && !this.#state.saving && !this.#state.file?.draft;
  }

  save() {
    const { file, saving, offline } = this.#state;
    if (
      !file?.draft ||
      !file.doc.revisionId ||
      !canEdit(file) ||
      file.conflict ||
      file.pendingWrite ||
      saving ||
      offline
    )
      return Promise.resolve();
    ++this.#generation;
    this.#firstEdit = undefined;
    this.#set({ file, saving: true });
    const write = this.#commit(
      file.doc.id,
      file.doc.revisionId,
      file.tab,
      file.draft
    );
    this.#writing = write;
    return write.finally(() => {
      if (this.#writing === write) this.#writing = undefined;
    });
  }

  async #commit(
    id: string,
    revision: string,
    tab: GoogleTab,
    sent: DocumentContent
  ) {
    const receipt: PendingWrite = { sent, confirmed: false };
    try {
      const { requests, inline } = googleBatch(tab, sent);
      const collaborative = inline && !this.#state.file!.strictRetry;
      if (!requests.length) {
        this.#accept({
          ...this.#state.file!,
          draft: undefined,
          merged: undefined,
        });
        return;
      }
      // Leave space for comments and explicit flushes within 60 writes/min.
      this.#nextWrite = Date.now() + 1100;
      receipt.revision = await this.#client.save(
        id,
        revision,
        requests,
        collaborative
      );
      receipt.confirmed = true;
      this.#previous = inline
        ? { content: tab.content, time: Date.now() }
        : undefined;
    } catch (error) {
      const code = error instanceof GoogleError ? error.code : undefined;
      if (code === 'denied' || code === 'missing') {
        this.#retryAt = Date.now() + 6000;
        this.#accessLost(error);
        return;
      }
      const latest = this.#state.file!;
      // Google rejected the submitted batch, but the writer may already
      // have corrected it or undone it while the request was running.
      if (
        code === 'invalid' &&
        latest.draft &&
        !sameContent(latest.draft, sent)
      ) {
        this.#set({
          file: sameContent(latest.draft, tab.content)
            ? { ...latest, draft: undefined, merged: undefined }
            : latest,
        });
        return;
      }
      if (code === 'unavailable' || code === 'expired' || code === 'limit') {
        this.#waitForRead(receipt, error);
        return;
      }
      if (code === 'conflict') {
        // Even a target revision can expire. Rebase the latest draft
        // against a fresh snapshot before scheduling the next write.
        try {
          const incoming = await this.#fetch(id, tab.id);
          const current = this.#state.file!;
          if (incoming.doc.revisionId !== revision) {
            const merged = mergeDraft(current, incoming, {
              previous: this.#typingBase,
            });
            if (merged) return this.#accept(merged);
          }
        } catch {
          // Preserve the latest local text when the conflict cannot be resolved.
        }
      }
      const current = this.#state.file!;
      this.#set({
        file: { ...current, conflict: code === 'conflict' },
        error: googleErrorMessage(error),
      });
      return;
    }
    try {
      // Only Docs is needed for the next write. Permission checks continue
      // on their own cadence. Read the latest local draft *after* this await.
      const incoming = await this.#fetch(
        id,
        tab.id,
        this.#state.file!.metadata
      );
      this.#settle(receipt, incoming);
    } catch (error) {
      this.#waitForRead(receipt, error);
    }
  }

  #waitForRead(receipt: PendingWrite, error: unknown) {
    const file = this.#state.file!;
    const latest = file.draft ?? file.tab.content;
    const committed = receipt.confirmed && sameContent(receipt.sent, latest);
    this.#retryAt =
      Date.now() +
      (error instanceof GoogleError && error.code === 'limit' ? 60000 : 1200);
    this.#set({
      file: {
        ...file,
        pendingWrite: receipt,
        draft: committed ? undefined : latest,
        merged: latest,
        tab: receipt.confirmed
          ? { ...file.tab, content: receipt.sent }
          : file.tab,
      },
      offline: googleErrorMessage(error),
    });
  }

  #settle(receipt: PendingWrite, incoming: LinkedFile) {
    const current = this.#state.file!;
    const latest = current.draft ?? current.tab.content;
    const sameTab = incoming.tab.id === current.tab.id;
    const sent = receipt.sent;
    if (
      receipt.confirmed &&
      incoming.doc.revisionId === current.doc.revisionId &&
      !sameContent(incoming.tab.content, sent)
    ) {
      // Google still returned the pre-write snapshot. Never replay an insert.
      this.#waitForRead(receipt, new GoogleError('unavailable'));
      return;
    }
    if (sameTab && sameContent(latest, incoming.tab.content))
      return this.#accept(incoming);
    const matchesSent = sameTab && sameContent(sent, incoming.tab.content);
    const acknowledged = receipt.confirmed || matchesSent;
    if (acknowledged && sameContent(latest, sent))
      return this.#accept(incoming);
    if (
      !acknowledged &&
      incoming.doc.revisionId === current.doc.revisionId &&
      sameContent(current.tab.content, incoming.tab.content) &&
      sameTab
    ) {
      // A failed transport left the server on the original revision. A new
      // batch calculated from this read is safe, even if the user kept typing.
      return this.#accept({
        ...incoming,
        draft: latest,
        merged: latest,
        strictRetry: true,
      });
    }
    if (
      sameTab &&
      (matchesSent ||
        (receipt.revision &&
          receipt.revision === incoming.doc.revisionId &&
          sameLayout(sent, incoming.tab.content)))
    ) {
      // Google may make default styles explicit. While typing, calculate
      // only the delta since the submitted snapshot on the new index map.
      this.#accept({
        ...incoming,
        tab: { ...incoming.tab, content: sent },
        draft: latest,
        merged: latest,
      });
      return;
    }
    // Someone else edited the document after the write. Use the submitted
    // text as the baseline only when Google confirmed that write.
    const merged = mergeDraft(current, incoming, {
      submitted: acknowledged ? sent : undefined,
      previous: this.#typingBase,
    });
    if (merged) return this.#accept(merged);
    this.#set({
      file: {
        ...current,
        metadata: incoming.metadata,
        pendingWrite: undefined,
        draft: latest,
        conflict: true,
      },
    });
  }
}

// Account-bound links, threads and suggestion IDs must not enter local storage.
// Keep a readable representation of the active tab, including table contents.
export function localTabContent(node: DocumentContent): DocumentContent {
  if (node.type === 'google_image' || node.type === 'google_object') {
    const label = node.attrs?.alt || node.attrs?.label || google.image;
    return {
      type: 'text',
      text: '[' + (typeof label === 'string' ? label : google.object) + ']',
    };
  }
  const copy = { ...node };
  if (node.content) copy.content = node.content.map(localTabContent);
  if (node.marks) {
    copy.marks = node.marks.filter((mark) => !mark.type.startsWith('google_'));
    if (
      node.marks.some((m) => m.type === 'google_delete') &&
      !copy.marks.some((m) => m.type === 'strike')
    )
      copy.marks.push({ type: 'strike' });
  }
  return copy;
}

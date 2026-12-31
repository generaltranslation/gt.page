import type { GitHubBinding } from './githubWorkspace.ts';
import { UserError } from '../editor/locale.ts';
import { libraryErrors } from './errors.ts';
import type { DocumentContent } from '../editor/schema';
import {
  type documentVersion,
  isBlankDraft,
  readDocument,
} from './documents.ts';
import { sameDraft } from './versions.ts';

export type StoredDocument = {
  formatVersion?: number;
  id: string;
  title?: string;
  importFormat?: 'md' | 'mdx' | 'txt';
  markdownUrl?: string;
  githubUrl?: string;
  // Never send authenticated files to a custom editor.
  githubAccess?: 'private';
  // Exact source at import or last commit, before Markdown normalization.
  githubSource?: string;
  githubTarget?: GitHubBinding;
  githubDirty?: boolean;
  content: DocumentContent;
  createdAt: number;
  updatedAt: number;
};
export type PageDocument = StoredDocument & {
  formatVersion: typeof documentVersion;
  title: string;
};

type RemoveResult = 'removed' | 'changed' | 'confirm';

export type DocumentStore = {
  list(): Promise<PageDocument[]>;
  save(doc: PageDocument): Promise<void>;
  // A blank draft with snapshots still needs confirmation.
  remove(
    id: string,
    mode: 'blank' | 'confirmed',
    replacement?: PageDocument
  ): Promise<RemoveResult>;
  history(id: string): Promise<PageDocument[]>;
  // Resolves to false when the latest version already matches the draft.
  checkpoint(doc: PageDocument): Promise<boolean>;
};

export const historyLimit = 25;
let connection: Promise<IDBDatabase> | undefined;

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('gt.page', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('documents', { keyPath: 'id' });
      db.createObjectStore('versions', { keyPath: ['id', 'updatedAt'] });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = db.onversionchange = () => {
        connection = undefined;
        db.close();
      };
      resolve(db);
    };
  });
}

// A successful request can still be rolled back. Report success only on commit.
async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  operation: (tx: IDBTransaction) => IDBRequest<T>
): Promise<T> {
  try {
    connection ??= openDatabase().catch((error) => {
      connection = undefined;
      throw error;
    });
    const db = await connection;
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      tx.onabort = () => reject(tx.error);
      const request = operation(tx);
      tx.oncomplete = () => resolve(request.result);
    });
  } catch (cause) {
    const full =
      cause instanceof DOMException && cause.name === 'QuotaExceededError';
    throw new UserError(full ? libraryErrors.quota : libraryErrors.access, {
      cause,
    });
  }
}

function versionsFor(id: string) {
  return IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
}

export const localDocuments: DocumentStore = {
  async list() {
    const docs = await run<StoredDocument[]>(['documents'], 'readonly', (tx) =>
      tx.objectStore('documents').getAll()
    );
    return docs.map(readDocument).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async save(doc) {
    await run(['documents'], 'readwrite', (tx) =>
      tx.objectStore('documents').put(doc)
    );
  },
  async remove(id, mode, replacement) {
    let result: RemoveResult = 'changed';
    await run(['documents', 'versions'], 'readwrite', (tx) => {
      // Check and delete in one transaction so another tab can't slip in a
      // new edit or snapshot between the two operations.
      const documents = tx.objectStore('documents');
      const versions = tx.objectStore('versions');
      const draft: IDBRequest<StoredDocument | undefined> | undefined =
        mode === 'blank' ? documents.get(id) : undefined;
      const snapshot = versions.getKey(versionsFor(id));
      snapshot.onsuccess = () => {
        if (draft?.result && !isBlankDraft(draft.result)) return;
        if (snapshot.result) {
          if (mode === 'blank') {
            result = 'confirm';
            return;
          }
          versions.delete(versionsFor(id));
        }
        if (replacement) documents.put(replacement);
        documents.delete(id);
        result = 'removed';
      };
      return snapshot;
    });
    return result;
  },
  async history(id) {
    const versions = await run<StoredDocument[]>(
      ['versions'],
      'readonly',
      (tx) => tx.objectStore('versions').getAll(versionsFor(id))
    );
    return versions.reverse().map(readDocument);
  },
  async checkpoint(doc) {
    let saved = false;
    // Allocate timestamps and prune in one transaction, even across browser tabs.
    await run(['versions'], 'readwrite', (tx) => {
      const versions = tx.objectStore('versions');
      const keys = versions.getAllKeys(versionsFor(doc.id));
      keys.onsuccess = () => {
        const previous = keys.result.at(-1) as [string, number] | undefined;
        function add() {
          saved = true;
          const updatedAt = Math.max(Date.now(), (previous?.[1] ?? 0) + 1);
          versions.add({ ...doc, updatedAt });
          const overflow = Math.max(0, keys.result.length + 1 - historyLimit);
          for (const key of keys.result.slice(0, overflow))
            versions.delete(key);
        }
        if (!previous) return add();
        // A repeat would push an older, different version out of the limit.
        const latest: IDBRequest<StoredDocument> = versions.get(previous);
        latest.onsuccess = () => {
          if (!sameDraft(latest.result, doc)) add();
        };
      };
      return keys;
    });
    return saved;
  },
};

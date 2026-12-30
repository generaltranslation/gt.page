// Optional host contract only. See ACCOUNT_SYNC.md for consent, isolation,
// retries and recovery. Importing this file never initializes a backend.
import type { Settings } from '../grading/document.ts';
import type { Revision } from '../remix/revisions.ts';
import type { Rule } from '../remix/rules.ts';
import type { Folder } from './folders.ts';
import type { GitHubAccess } from './githubAuth.ts';
import type { GoogleClient } from './googleClient.ts';
import type { GoogleSession } from './googleSession.ts';
import type { GoogleThreads } from './googleThreads.ts';
import type { IntegrationId, Integrations } from './integrations.ts';
import type { PageDocument } from './storage.ts';

/** Supply one adapter per account backend. No adapter means local use. */
export interface AccountSyncBackend {
  readonly id: string;
  readonly label: string;
  /** Return null when signed out. Never launch an interactive flow here. */
  restore(signal: AbortSignal): Promise<AccountSession | null>;
  signIn(signal: AbortSignal): Promise<AccountSession>;
}

/** Server-backed operations for a single authorized provider identity. */
export type ProviderClients = {
  github: Pick<Integrations['github'], 'target' | 'save'> & {
    /** Return the exact source, including for read-only tags and commits. */
    read(url: string, signal: AbortSignal): Promise<string>;
  };
  'google-docs': Pick<GoogleClient, 'pick'> &
    ConstructorParameters<typeof GoogleSession>[0] &
    ConstructorParameters<typeof GoogleThreads>[0];
};

type ProviderAccess = { github: GitHubAccess; 'google-docs': 'drive.file' };

// A new integration can ship locally before a backend supports it.
export type SyncProvider = Extract<IntegrationId, keyof ProviderClients>;

export type SyncedConnection<P extends SyncProvider = SyncProvider> = {
  [K in P]: {
    id: string;
    provider: K;
    access: ProviderAccess[K];
    /** Stable identity at the provider. The label is only for display. */
    subject: string;
    label: string;
    status: 'connected' | 'reauthorize';
  };
}[P];

/** A draft is keyed by its ID. Other kinds are singletons per account.
 * A null value records a deletion and retains the key and revision. */
export type SyncRecord =
  | { kind: 'draft'; id: string; value: Omit<PageDocument, 'id'> | null }
  | { kind: 'library'; value: { folders: Folder[]; order: string[] } | null }
  | {
      kind: 'preferences';
      value: {
        theme: 'light' | 'dark';
        settings: Pick<Settings, 'target' | 'disabled'>;
      } | null;
    }
  | { kind: 'rules'; value: Rule[] | null }
  | {
      kind: 'editor';
      value: Pick<Revision, 'sources' | 'documentVersion'> | null;
    };

export type SyncChange = { record: SyncRecord; revision: string };

export type SyncWrite = {
  /** Unique per logical write. Reuse only for an identical retry. */
  mutationId: string;
  /** Null creates a new key. Updates and deletions require an exact revision. */
  baseRevision: string | null;
  record: SyncRecord;
};

/** A session binds all operations to the authenticated account on this device. */
export interface AccountSession {
  readonly account: { id: string; label: string };
  readonly providers: readonly SyncProvider[];
  signOut(signal: AbortSignal): Promise<void>;

  connections(signal: AbortSignal): Promise<readonly SyncedConnection[]>;
  /** Explicit user action. Pass null to add, or an existing ID to reconnect. */
  authorize<P extends SyncProvider>(
    provider: P,
    connectionId: string | null,
    access: ProviderAccess[P],
    signal: AbortSignal
  ): Promise<SyncedConnection<P>>;
  revoke(connectionId: string, signal: AbortSignal): Promise<void>;
  /** Invalidate the client when the session ends or the grant is revoked. */
  client<C extends SyncedConnection>(
    connection: C
  ): ProviderClients[C['provider']];

  /** Null starts a snapshot. Resume with the returned opaque cursor. */
  pull(
    cursor: string | null,
    signal: AbortSignal
  ): Promise<{
    changes: readonly SyncChange[];
    cursor: string;
    hasMore: boolean;
  }>;
  push(
    write: SyncWrite,
    signal: AbortSignal
  ): Promise<
    | { applied: true; revision: string }
    | { applied: false; current: SyncChange | null }
  >;
}

/** Adapter failures reject with these codes. Cancellation uses AbortError. */
export type AccountSyncError = Error & {
  code:
    | 'signed-out'
    | 'reauthorize'
    | 'forbidden'
    | 'invalid'
    | 'cursor-expired'
    | 'quota'
    | 'unavailable';
  retryAfterMs?: number;
};

import { driveErrors } from './errors';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { googleErrorMessage } from '../library/errors';
import { formatMessage } from '../editor/locale';
import { commentTargets, type CommentSelection } from '../editor/linked';
import { GoogleThreads, type CommentDraft } from '../library/googleThreads';
import { googleCommentRange } from '../library/googleRange';
import { watchGoogle } from '../library/googlePoll';
import type { RecentGoogleDoc } from '../library/googleClient';
import type { Integrations } from '../library/integrations';
import { canEdit, localTabContent } from '../library/googleSession';
import { makeDocument } from '../library/documents';
import { localDocuments, type PageDocument } from '../library/storage';
import { drive } from './messages.en-US';
import { useUnloadGuard } from './saveStatus';

export type GoogleControls = ReturnType<typeof useGoogleDocs>;
export type GoogleAction =
  | { kind: 'settings'; error?: string }
  | { kind: 'new' }
  | { kind: 'rename'; id: string; title: string }
  | { kind: 'recent'; files: RecentGoogleDoc[] };

export function useGoogleDocs(
  integration: Integrations['googleDocs'],
  onOpen: () => void,
  onCopy: (doc: PageDocument) => void
) {
  const { client, session } = integration;
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const { file } = state;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [discards, setDiscards] = useState(0);
  const [pending, setPending] = useState(false);
  const [signIn, setSignIn] = useState<AbortController>();
  const [action, setAction] = useState<
    GoogleAction | { kind: 'retrySettings'; error: string }
  >();
  const [error, setError] = useState('');
  const [comments, showComments] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [anchor, setAnchor] = useState<{ id: string }>();
  const dirty = !!file?.draft;
  const id = file?.doc.id;
  const connected = integration.connected;
  const discussion = useMemo(
    () =>
      new GoogleThreads(client, id ?? '', () => session.invalidateAnchors()),
    [client, id, session]
  );
  const notes = useSyncExternalStore(discussion.subscribe, discussion.snapshot);
  const unsent = !!notes.draft?.text.trim() || !!notes.posting;
  const selection = useRef<CommentSelection | undefined>(undefined);
  const [selected, setSelected] = useState(false);
  const canComment = !!file?.metadata.canComment && connected;
  const targets = useMemo(
    () => commentTargets(file?.doc.tabs ?? [], notes.threads ?? []),
    [file?.doc.tabs, notes.threads]
  );
  const quotes = useMemo(
    () =>
      notes.threads?.filter(
        (t) => !t.resolved && targets.get(t.id) === file?.tab.id
      ),
    [notes.threads, targets, file?.tab.id]
  );
  const busy = pending || switching;
  const editable = file && canEdit(file);
  // Remember where the request started, even while Google's picker covers
  // the editor and Settings has to be closed.
  const inSettings = action?.kind === 'settings';
  const reportError = useCallback(
    (message: string) => {
      if (!inSettings) return setError(message);
      setAction((current) => {
        if (!current) return { kind: 'retrySettings', error: message };
        if (current === action) return { kind: 'settings', error: message };
        return current;
      });
    },
    [inSettings, action]
  );
  // A browser handoff can fail while the writer is using another dialog.
  // Wait for it (and any successor) to close without taking keyboard focus.
  useEffect(() => {
    if (action?.kind !== 'retrySettings') return;
    const controller = new AbortController();
    const retry = { kind: 'settings', error: action.error } as const;
    function resume() {
      const dialog = document.querySelector('dialog:modal');
      if (dialog) {
        dialog.addEventListener('close', resume, {
          once: true,
          signal: controller.signal,
        });
      } else setAction((current) => (current === action ? retry : current));
    }
    resume();
    return () => controller.abort();
  }, [action]);
  const keepReply = useCallback(() => {
    if (!unsent) return false;
    showComments(true);
    reportError(driveErrors.unsent);
    return true;
  }, [unsent, reportError]);
  const withSaved = useCallback(
    (proceed: () => void) => {
      if (busy || confirmDiscard) return;
      const current = session.snapshot();
      if (!current.file?.draft && !current.saving) {
        proceed();
        return;
      }
      setSwitching(true);
      void integration.save().then(
        (saved) => {
          setSwitching(false);
          if (saved) return proceed();
          const { error, offline, file } = session.snapshot();
          if (inSettings || (!error && !offline && !file?.conflict))
            reportError(error || offline || driveErrors.unsaved);
        },
        (reason: unknown) => {
          setSwitching(false);
          reportError(googleErrorMessage(reason));
        }
      );
    },
    [busy, confirmDiscard, session, integration, inSettings, reportError]
  );

  const leave = useCallback(
    (after?: () => void) => {
      if (keepReply()) return;
      withSaved(() => {
        if (!session.close()) return reportError(driveErrors.unsaved);
        setError('');
        showComments(false);
        setAnchor(undefined);
        after?.();
      });
    },
    [session, keepReply, withSaved, reportError]
  );

  useEffect(() => {
    if (!id || !connected || busy || confirmDiscard) return;
    const stop = session.autosave();
    function onHide() {
      if (document.hidden) void integration.save();
    }
    function resume() {
      if (session.snapshot().offline) void session.refresh(true);
    }
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', resume);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', resume);
    };
  }, [integration, session, id, connected, busy, confirmDiscard]);

  useEffect(() => {
    if (!id || pending || !connected) return;
    return watchGoogle(() => session.poll());
  }, [session, id, pending, connected]);

  useEffect(() => {
    if (!id || pending || !connected) return;
    return watchGoogle(() => discussion.refresh(), comments ? 650 : 1500);
  }, [discussion, id, pending, connected, comments]);

  useUnloadGuard(dirty || unsent);

  useEffect(() => {
    if (!id) return;
    function keydown(event: KeyboardEvent) {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 's' ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      if (!busy && connected && !confirmDiscard && !event.repeat) {
        setError('');
        void integration.save();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [integration, id, busy, connected, confirmDiscard]);

  function run(action: () => Promise<void>) {
    setPending(true);
    setError('');
    action()
      .catch((e: unknown) => reportError(googleErrorMessage(e)))
      .finally(() => setPending(false));
  }
  function opened() {
    setAnchor(undefined);
    showComments(false);
    setError('');
    onOpen();
  }
  function open() {
    if (!integration.connected) {
      setAction(undefined);
      return reconnect();
    }
    if (keepReply()) return;
    withSaved(() =>
      run(async () => {
        // Google mounts its own picker below native modal dialogs.
        setAction(undefined);
        if (await integration.pick()) opened();
      })
    );
  }
  function create() {
    if (!keepReply()) withSaved(() => setAction({ kind: 'new' }));
  }
  function rename() {
    if (!file?.metadata.canRename) return;
    withSaved(() =>
      setAction({ kind: 'rename', id: file.doc.id, title: file.doc.title })
    );
  }
  function recent() {
    if (keepReply()) return;
    withSaved(() =>
      run(async () => {
        const files = await client.recent();
        setAction({ kind: 'recent', files });
      })
    );
  }
  function reconnect() {
    const controller = new AbortController();
    setSignIn(controller);
    run(async () => {
      try {
        if (!(await integration.connect(controller.signal))) return;
      } catch (error) {
        if (controller.signal.aborted) return;
        throw error;
      } finally {
        setSignIn(undefined);
      }
      await session.refresh(true);
    });
  }
  function disconnect() {
    leave(() =>
      run(async () => {
        await integration.disconnect();
        setAction(undefined);
      })
    );
  }
  function copy() {
    if (!file?.metadata.canCopy || busy || keepReply()) return;
    const content = file.draft ?? file.tab.content;
    const copy = makeDocument(
      formatMessage(drive.copyTitle, { title: file.doc.title }),
      localTabContent(content)
    );
    run(async () => {
      // Wait for IndexedDB to commit before releasing the only dirty copy.
      await localDocuments.save(copy);
      const current = session.snapshot().file;
      if (
        current &&
        (current.draft ?? current.tab.content) === content &&
        session.close(true)
      ) {
        showComments(false);
        setAnchor(undefined);
        onCopy(copy);
      }
    });
  }
  function discard() {
    setConfirmDiscard(false);
    setError('');
    session.discard();
    setDiscards((n) => n + 1);
    void session.refresh(true);
  }
  function select(tab: string) {
    withSaved(() => {
      if (!session.select(tab)) return;
      setAnchor(undefined);
      onOpen();
    });
  }
  function toggleComments(open: boolean, comment?: string) {
    setAnchor(comment ? { id: comment } : undefined);
    showComments(open);
  }
  function onCommentSelection(next?: CommentSelection) {
    selection.current = next;
    setSelected(!!next);
  }
  function compose(draft?: CommentDraft) {
    if (error === driveErrors.unsent) setError('');
    discussion.compose(draft);
  }
  function addComment() {
    if (!file || !canComment || busy) return;
    toggleComments(true);
    if (notes.draft) return;
    const selected = selection.current;
    const revision = !file.draft && !file.pendingWrite && file.doc.revisionId;
    const range =
      selected && revision && googleCommentRange(file.tab, selected);
    compose({
      kind: 'create',
      text: '',
      quote: selected?.quote,
      anchor: range && revision ? { revision, range } : undefined,
    });
  }
  async function post(command: Parameters<GoogleThreads['post']>[0]) {
    if (!canComment || busy || notes.posting || !id) return;
    const thread = await discussion.post(command);
    if (session.snapshot().file?.doc.id !== id) return;
    if (!thread) return;
    if (error === driveErrors.unsent) setError('');
    if (command.kind === 'create') setAnchor({ id: thread });
    if (command.kind === 'delete' || command.kind === 'resolve')
      setAnchor(undefined);
    if (command.kind === 'create' && command.anchor) void session.refresh(true);
  }
  const message =
    error ||
    (file?.conflict
      ? file.metadata.canCopy
        ? driveErrors.changes
        : driveErrors.changesRestricted
      : state.error ||
        state.offline ||
        (dirty && !editable ? driveErrors.unavailable : ''));
  const page = file && {
    id: 'google:' + file.doc.id + ':' + file.tab.id,
    title: file.doc.title,
    content: file.draft ?? file.tab.content,
  };
  return {
    ...state,
    highlight,
    setHighlight,
    client,
    session,
    busy,
    page,
    editable,
    connected,
    message,
    error,
    setError,
    confirmDiscard,
    setConfirmDiscard,
    discards,
    discard,
    prepare: integration.prepare,
    opened,
    open,
    create,
    rename,
    recent,
    settings: () => setAction({ kind: 'settings' }),
    action: action?.kind === 'retrySettings' ? undefined : action,
    closeAction: () => setAction(undefined),
    select,
    leave,
    close: () => leave(),
    reconnect,
    cancelSignIn: signIn && (() => signIn.abort()),
    disconnect,
    copy,
    comments: !!file && comments,
    unsent,
    toggleComments,
    canComment,
    notes,
    addComment,
    selected,
    compose,
    post,
    quotes,
    targets,
    onCommentSelection,
    discussion,
    anchor,
  };
}

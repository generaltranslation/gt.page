import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { formatMessage } from '../editor/locale';
import { commentTargets, type CommentSelection } from '../editor/linked';
import { GoogleThreads, type CommentDraft } from '../library/googleThreads';
import { googleCommentRange } from '../library/googleRange';
import { watchGoogle } from '../library/googlePoll';
import { GoogleClient } from '../library/googleClient';
import {
  canEdit,
  GoogleSession,
  localTabContent,
} from '../library/googleSession';
import { makeDocument } from '../library/documents';
import { localDocuments, type PageDocument } from '../library/storage';
import { drive } from './messages.en-US';

export type GoogleControls = ReturnType<typeof useGoogleDocs>;

export function useGoogleDocs(
  onOpen: () => void,
  onCopy: (doc: PageDocument) => void,
  previewing: boolean
) {
  // Keep the authorizing client and its document session together across
  // renders and module reloads. A new client has no in-memory access token.
  const [{ client, session }] = useState(() => {
    const client = new GoogleClient();
    return { client, session: new GoogleSession(client) };
  });
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const { file } = state;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [comments, showComments] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [anchor, setAnchor] = useState<{ id: string }>();
  const dirty = !!file?.draft;
  const id = file?.doc.id;
  const connected = client.connected;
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
  const keepReply = useCallback(() => {
    if (!unsent) return false;
    showComments(true);
    setError(drive.unsent);
    return true;
  }, [unsent]);
  const withSaved = useCallback(
    (proceed: () => void) => {
      if (busy || confirmDiscard) return;
      const current = session.snapshot();
      if (!current.file?.draft && !current.saving) {
        proceed();
        return;
      }
      setSwitching(true);
      void session.flush().then((saved) => {
        setSwitching(false);
        if (saved) proceed();
        else if (
          !session.snapshot().error &&
          !session.snapshot().offline &&
          !session.snapshot().file?.conflict
        )
          setError(drive.unsaved);
      });
    },
    [busy, confirmDiscard, session]
  );

  const leave = useCallback(
    (after?: () => void) => {
      if (keepReply()) return;
      withSaved(() => {
        if (!session.close()) return;
        setError('');
        showComments(false);
        setAnchor(undefined);
        after?.();
      });
    },
    [session, keepReply, withSaved]
  );

  useEffect(() => {
    if (!id || !connected || busy || confirmDiscard || previewing) return;
    const stop = session.autosave();
    function onHide() {
      if (document.hidden) void session.flush();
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
  }, [session, id, connected, busy, confirmDiscard, previewing]);

  useEffect(() => {
    if (!id || pending || !connected) return;
    return watchGoogle(() => session.poll());
  }, [session, id, pending, connected]);

  useEffect(() => {
    if (!id || pending || !connected) return;
    return watchGoogle(() => discussion.refresh(), comments ? 650 : 1500);
  }, [discussion, id, pending, connected, comments]);

  useEffect(() => {
    if (!dirty && !unsent) return;
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty, unsent]);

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
      if (
        !previewing &&
        !busy &&
        connected &&
        !confirmDiscard &&
        !event.repeat
      ) {
        setError('');
        void session.flush();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [session, id, previewing, busy, connected, confirmDiscard]);

  function run(action: () => Promise<void>) {
    setPending(true);
    setError('');
    action()
      .catch((e: Error) => setError(e.message))
      .finally(() => setPending(false));
  }
  function prepare() {
    if (client.configured)
      void client.prepare().catch(() => {
        // A click retries loading the SDK and reports any failure.
      });
  }
  function open() {
    if (keepReply()) return;
    withSaved(() =>
      run(async () => {
        const selected = await client.pick();
        if (selected && (await session.open(selected))) {
          setAnchor(undefined);
          showComments(false);
          onOpen();
        }
      })
    );
  }
  function reconnect() {
    run(async () => {
      if (await client.connect()) await session.refresh(true);
    });
  }
  function disconnect() {
    leave(() => run(() => client.disconnect()));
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
    if (error === drive.unsent) setError('');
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
    if (error === drive.unsent) setError('');
    if (command.kind === 'create') setAnchor({ id: thread });
    if (command.kind === 'delete' || command.kind === 'resolve')
      setAnchor(undefined);
    if (command.kind === 'create' && command.anchor) void session.refresh(true);
  }
  const message =
    error ||
    (file?.conflict
      ? drive.changes
      : state.error ||
        state.offline ||
        (dirty && !editable ? drive.unavailable : ''));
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
    discard,
    prepare,
    open,
    select,
    leave,
    close: () => leave(),
    reconnect,
    disconnect,
    copy,
    comments: !!file && comments,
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

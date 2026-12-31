import { driveErrors } from './errors';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  RotateCcw,
  X,
} from 'lucide-react';
import { Loading, Sidebar } from '../editor/Surfaces';
import { locale } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import type { GoogleComment } from '../library/googleClient';
import type { CommentDraft } from '../library/googleThreads';
import { drive } from './messages.en-US';
import type { GoogleControls } from './useGoogleDocs';

type Props = { google: GoogleControls };
const date = new Intl.DateTimeFormat(locale, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function Composer({
  google: g,
  draft,
  missing,
}: Props & { draft: CommentDraft; missing?: boolean }) {
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const { posting, writingError } = g.notes;
  const title =
    draft.kind === 'edit'
      ? drive.editText
      : draft.kind === 'reply'
        ? drive.writeReply
        : drive.newComment;
  const text = draft.text.trim();
  const stale =
    draft.kind === 'create' &&
    draft.anchor &&
    draft.anchor.revision !== g.file?.doc.revisionId;
  const long = new TextEncoder().encode(text).length > 2048;
  const disabled =
    missing || stale || long || !text || posting || g.busy || !g.canComment;
  return (
    <form
      className='comment-form'
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled) void g.post({ ...draft, text });
      }}
    >
      {draft.kind === 'create' && draft.quote && (
        <>
          <blockquote>{draft.quote}</blockquote>
          {stale && (
            <p role='alert'>
              {driveErrors.selectionChanged}{' '}
              <button
                type='button'
                disabled={posting}
                onClick={() => g.compose({ ...draft, anchor: undefined })}
              >
                {drive.useQuote}
              </button>
            </p>
          )}
          {!draft.anchor && <p>{drive.quoteOnly}</p>}
        </>
      )}
      <textarea
        ref={input}
        rows={3}
        value={draft.text}
        aria-label={title}
        placeholder={title}
        readOnly={posting}
        onChange={(e) => g.compose({ ...draft, text: e.target.value })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || posting) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            g.compose();
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {missing && <p role='alert'>{driveErrors.missingThread}</p>}
      {long && <p role='alert'>{driveErrors.tooLong}</p>}
      {writingError && (
        <p role='alert'>
          {writingError} {drive.retryComment}
        </p>
      )}
      <div className='comment-controls'>
        <button type='button' disabled={posting} onClick={() => g.compose()}>
          {editor.cancel}
        </button>
        <button type='submit' className='dark-button' disabled={disabled}>
          {posting ? (
            <Loading>{drive.posting}</Loading>
          ) : draft.kind === 'reply' ? (
            drive.reply
          ) : draft.kind === 'edit' ? (
            drive.savePost
          ) : (
            drive.post
          )}
        </button>
      </div>
    </form>
  );
}

function Post({
  google: g,
  thread,
  reply,
}: Props & {
  thread: GoogleComment;
  reply?: GoogleComment['replies'][number];
}) {
  const [confirm, setConfirm] = useState(false);
  const item = reply ?? thread;
  const { draft, posting } = g.notes;
  const editing =
    draft?.kind === 'edit' &&
    draft.thread === thread.id &&
    draft.reply === reply?.id;
  const time = Date.parse(item.createdTime);
  return (
    <div className='comment-post'>
      <div className='comment-byline'>
        <strong>{item.author || drive.anonymous}</strong>
        {Number.isFinite(time) && (
          <time dateTime={item.createdTime}>{date.format(time)}</time>
        )}
      </div>
      {editing ? <Composer google={g} draft={draft} /> : <p>{item.text}</p>}
      {item.mine &&
        g.canComment &&
        !draft &&
        (confirm ? (
          <div className='comment-confirm'>
            <p>{reply ? drive.deleteReply : drive.deleteThread}</p>
            <div className='comment-controls'>
              <button
                type='button'
                disabled={posting}
                onClick={() => setConfirm(false)}
              >
                {editor.cancel}
              </button>
              <button
                type='button'
                className='danger'
                disabled={posting || g.busy}
                onClick={() => {
                  setConfirm(false);
                  void g.post({
                    kind: 'delete',
                    thread: thread.id,
                    reply: reply?.id,
                  });
                }}
              >
                {drive.remove}
              </button>
            </div>
          </div>
        ) : (
          <div className='comment-edit'>
            <button
              type='button'
              disabled={posting}
              onClick={() =>
                g.compose({
                  kind: 'edit',
                  thread: thread.id,
                  reply: reply?.id,
                  text: item.text,
                })
              }
            >
              {drive.editPost}
            </button>
            <button
              type='button'
              disabled={posting}
              onClick={() => setConfirm(true)}
            >
              {drive.remove}
            </button>
          </div>
        ))}
    </div>
  );
}

function Thread({ google: g, thread }: Props & { thread: GoogleComment }) {
  const { draft, posting } = g.notes;
  const selected = useRef<HTMLElement>(null);
  const active = g.anchor?.id === thread.id;
  const target = g.targets.get(thread.id);
  const writing =
    draft && draft.kind !== 'create' && draft.thread === thread.id;
  useEffect(() => {
    if (active) selected.current?.scrollIntoView({ block: 'nearest' });
  }, [active, g.anchor]);
  return (
    <article
      className='thread'
      data-selected={active || writing || undefined}
      ref={selected}
    >
      {thread.resolved && (
        <div className='resolved-label'>
          <Check size={14} />
          {drive.resolved}
        </div>
      )}
      {target !== undefined ? (
        <button
          type='button'
          className='comment-quote'
          onClick={() => {
            if (target !== g.file!.tab.id) {
              g.select(target);
              if (g.file!.draft) return;
            }
            g.toggleComments(window.innerWidth >= 900, thread.id);
          }}
        >
          {thread.quote || drive.selectedText}
        </button>
      ) : (
        thread.quote && <blockquote>{thread.quote}</blockquote>
      )}
      <Post google={g} thread={thread} />
      {thread.replies.map((reply) => (
        <Post key={reply.id} google={g} thread={thread} reply={reply} />
      ))}
      {writing && draft.kind === 'reply' && (
        <Composer google={g} draft={draft} />
      )}
      {g.canComment && !draft && (
        <div className='comment-actions'>
          {!thread.resolved && (
            <button
              type='button'
              disabled={posting}
              onClick={() =>
                g.compose({ kind: 'reply', thread: thread.id, text: '' })
              }
            >
              {drive.reply}
            </button>
          )}
          <button
            type='button'
            disabled={posting || g.busy}
            onClick={() =>
              void g.post({
                kind: 'resolve',
                thread: thread.id,
                resolved: !thread.resolved,
              })
            }
          >
            {thread.resolved ? <RotateCcw size={14} /> : <Check size={14} />}
            {thread.resolved ? drive.reopen : drive.resolve}
          </button>
        </div>
      )}
    </article>
  );
}

export function GoogleComments({ google: g }: Props) {
  const { draft, threads, readingError, writingError, posting } = g.notes;
  const [history, setHistory] = useState(false);
  const open = threads?.filter((t) => !t.resolved);
  const resolved = threads?.filter((t) => t.resolved);
  const target =
    draft && draft.kind !== 'create'
      ? threads?.find((t) => t.id === draft.thread)
      : undefined;
  const missing =
    draft &&
    draft.kind !== 'create' &&
    (!target ||
      (draft.kind === 'edit' &&
        !!draft.reply &&
        !target.replies.some((r) => r.id === draft.reply)));
  const show =
    history || target?.resolved || resolved?.some((t) => t.id === g.anchor?.id);
  return (
    <Sidebar
      side='right'
      enter
      className='google-comments'
      label={drive.comments}
    >
      <header className='row-between'>
        <h2>{drive.comments}</h2>
        <button
          type='button'
          aria-label={drive.closeComments}
          onClick={() => g.toggleComments(false)}
        >
          <X size={16} />
        </button>
      </header>
      <div className='thread-list'>
        {draft && (draft.kind === 'create' || missing) ? (
          <div className='thread'>
            <Composer google={g} draft={draft} missing={missing} />
          </div>
        ) : g.canComment && !draft ? (
          <button
            type='button'
            className='add-comment'
            title={drive.addShortcut}
            disabled={posting || g.busy}
            onClick={g.addComment}
          >
            <MessageSquarePlus size={16} />
            {drive.addComment}
          </button>
        ) : (
          !g.canComment && <p>{drive.viewOnly}</p>
        )}
        {!draft && writingError && <p role='alert'>{writingError}</p>}
        {readingError ? (
          <p role='alert'>
            {readingError}{' '}
            <button
              type='button'
              onClick={() => void g.discussion.refresh(true)}
            >
              {drive.retry}
            </button>
          </p>
        ) : !threads ? (
          <p>
            <Loading>{drive.loadingComments}</Loading>
          </p>
        ) : (
          !draft && !threads.length && <p>{drive.noComments}</p>
        )}
        {open?.map((thread) => (
          <Thread google={g} key={thread.id} thread={thread} />
        ))}
        {!!resolved?.length && (
          <>
            <button
              type='button'
              aria-expanded={!!show}
              className='resolved-toggle'
              onClick={() => {
                if (show) g.toggleComments(true);
                setHistory(!show);
              }}
            >
              {show ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{' '}
              {show ? drive.hideResolved : drive.showResolved} (
              {resolved.length})
            </button>
            {show &&
              resolved.map((thread) => (
                <Thread google={g} key={thread.id} thread={thread} />
              ))}
          </>
        )}
      </div>
    </Sidebar>
  );
}

import { DocumentTextIcon } from '@heroicons/react/16/solid';
import {
  ChevronDown,
  Copy,
  Highlighter,
  LogOut,
  MessageSquare,
  MessageSquarePlus,
  RefreshCw,
  Undo2,
  X,
} from 'lucide-react';
import { Dropdown, Modal } from '../editor/Surfaces';
import { formatMessage } from '../editor/locale';
import { editor } from '../editor/messages.en-US';
import { dialog, drive, workspace } from './messages.en-US';
import type { GoogleControls } from './useGoogleDocs';

type Props = { google: GoogleControls };

export function GoogleDiscardDialog({
  title,
  close,
  submit,
}: {
  title: string;
  close: () => void;
  submit: () => void;
}) {
  return (
    <Modal label={drive.discardTitle} onClose={close} onSubmit={submit}>
      <div className='dialog-content'>
        <div className='row-between'>
          <h2>{drive.discardTitle}</h2>
          <button type='button' onClick={close} aria-label={dialog.close}>
            <X size={16} />
          </button>
        </div>
        <p>{formatMessage(drive.discardDetail, { title })}</p>
        <div className='dialog-actions'>
          <button type='button' onClick={close}>
            {editor.cancel}
          </button>
          <button type='submit' className='destroy'>
            {drive.discard}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function GoogleTabs({ google }: Props) {
  const { file } = google;
  if (!file) return null;
  return (
    <nav className='google-tabs' aria-label={drive.tabs}>
      <h2 className='ellipsis' title={file.doc.title}>
        {file.doc.title}
      </h2>
      {file.doc.tabs.map((tab) => (
        <button
          key={tab.id}
          type='button'
          aria-current={tab.id === file.tab.id ? 'page' : undefined}
          disabled={google.busy || !!file.pendingWrite}
          style={{ paddingLeft: 10 + 12 * tab.depth }}
          onClick={() => google.select(tab.id)}
        >
          <DocumentTextIcon className='inline-icon' />
          <span className='ellipsis'>{tab.title}</span>
        </button>
      ))}
    </nav>
  );
}

export function GoogleMenu({ google: g }: Props) {
  const { file } = g;
  if (!file) return null;
  const paused = !!(
    g.offline ||
    !g.connected ||
    file.conflict ||
    (file.draft && (g.message || !g.editable))
  );
  const status = paused
    ? file.draft
      ? drive.changed
      : drive.paused
    : g.saving || file.draft
      ? drive.saving
      : g.editable
        ? drive.saved
        : drive.viewing;
  return (
    <>
      <Dropdown
        className='file-menu google-menu'
        trigger={
          <>
            <DocumentTextIcon className='inline-icon' />
            <span className='ellipsis'>{file.doc.title}</span>
            <ChevronDown size={14} />
          </>
        }
      >
        <button
          disabled={g.busy || g.saving}
          onClick={() => void g.session.refresh(true)}
        >
          <RefreshCw />
          {drive.refresh}
        </button>
        <button
          aria-pressed={g.highlight}
          onClick={() => g.setHighlight(!g.highlight)}
        >
          <Highlighter />
          {drive.highlight}
        </button>
        {file.metadata.canCopy && (
          <button
            disabled={g.busy || g.saving}
            onClick={g.copy}
            title={drive.copyHint}
          >
            <Copy />
            {drive.localCopy}
          </button>
        )}
        {file.draft && (
          <button
            disabled={g.busy || g.saving}
            onClick={() => g.setConfirmDiscard(true)}
          >
            <Undo2 />
            {drive.discard}
          </button>
        )}
        <button disabled={g.busy} onClick={g.close}>
          <X />
          {drive.close}
        </button>
        <button disabled={g.busy} onClick={g.disconnect}>
          <LogOut />
          {drive.disconnect}
        </button>
      </Dropdown>
      <output
        className='save-state google-state'
        aria-label={status}
        title={status + ' · ' + drive.review}
      >
        <span
          className={
            'status-dot' + (paused ? ' paused' : file.draft ? ' saving' : '')
          }
        />
        <span className='status-label'>{status}</span>
      </output>
    </>
  );
}

export function GoogleActions({ google: g }: Props) {
  const count = g.notes.threads?.filter((t) => !t.resolved).length;
  return (
    <>
      {g.canComment && g.selected && !g.comments && !g.notes.draft && (
        <button
          type='button'
          title={drive.addShortcut}
          aria-label={drive.addComment}
          disabled={g.busy}
          onClick={g.addComment}
        >
          <MessageSquarePlus size={16} />
        </button>
      )}
      <button
        type='button'
        title={drive.comments}
        aria-label={drive.comments}
        aria-pressed={g.comments}
        onClick={() => g.toggleComments(!g.comments)}
      >
        <MessageSquare size={16} />
        {!!count && <span className='comment-count'>{count}</span>}
      </button>
    </>
  );
}

export function GoogleFeedback({ google: g }: Props) {
  const { file } = g;
  if (!g.message && (!file || g.connected)) return null;
  return (
    <div className='google-feedback' role='alert'>
      <span>{g.message || drive.paused}</span>
      {file && !g.connected && (
        <button disabled={g.busy} onClick={g.reconnect}>
          {drive.reconnect}
        </button>
      )}
      {file?.draft && (
        <>
          {file.metadata.canCopy && (
            <button
              disabled={g.busy || g.saving}
              title={drive.copyHint}
              onClick={g.copy}
            >
              {drive.localCopy}
            </button>
          )}
          <button
            disabled={g.busy || g.saving}
            onClick={() => g.setConfirmDiscard(true)}
          >
            {drive.discard}
          </button>
        </>
      )}
      {g.error || !file ? (
        <button
          aria-label={workspace.dismiss}
          onClick={() => (g.error ? g.setError('') : g.close())}
        >
          <X size={14} />
        </button>
      ) : (
        g.offline &&
        g.connected && (
          <button
            disabled={g.busy}
            onClick={() => void g.session.refresh(true)}
          >
            {drive.retry}
          </button>
        )
      )}
    </div>
  );
}

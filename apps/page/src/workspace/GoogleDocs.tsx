import { useState, type CSSProperties } from 'react';
import { DocumentTextIcon } from '@heroicons/react/16/solid';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Highlighter,
  LogIn,
  MessageSquare,
  MessageSquarePlus,
  PenLine,
  RefreshCw,
  Settings,
  Undo2,
  X,
} from 'lucide-react';
import { Dropdown, Loading, Modal } from '../editor/Surfaces';
import { formatMessage } from '../editor/locale';
import { googleUrl } from '../library/googleUrl';
import { googleErrors } from '../library/errors';
import { integrationMessages } from '../library/messages.en-US';
import { GoogleDocsMark } from './BrandMarks';
import { ExternalLink } from './ExternalLink';
import { drive, workspace } from './messages.en-US';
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
    <Modal
      title={formatMessage(drive.discardTitle, { title })}
      command={drive.discard}
      destructive
      onClose={close}
      onSubmit={submit}
    >
      <p>{drive.discardDetail}</p>
    </Modal>
  );
}

export type GoogleTabControls = Pick<
  GoogleControls,
  'file' | 'busy' | 'select'
>;

export function GoogleTabs({ google }: { google: GoogleTabControls }) {
  const [expanded, setExpanded] = useState(true);
  const { file } = google;
  if (!file) return null;
  const label = formatMessage(workspace.fileInfo, {
    title: file.doc.title,
    type: workspace.googleDocs,
  });
  return (
    <div className='google-tabs'>
      <div className='document-row'>
        <button
          type='button'
          className='folder-toggle'
          data-entry=''
          aria-label={label}
          title={label}
          aria-expanded={expanded}
          aria-current={!expanded ? 'page' : undefined}
          onClick={() => setExpanded(!expanded)}
        >
          <GoogleDocsMark />
          <span className='ellipsis'>{file.doc.title}</span>
          <ChevronDown size={14} />
        </button>
      </div>
      {expanded && (
        <fieldset
          className='folder-contents'
          aria-label={drive.tabs}
          style={{ '--level': 2 } as CSSProperties}
        >
          {file.doc.tabs.map((tab) => (
            <div className='document-row' key={tab.id}>
              <button
                type='button'
                data-entry=''
                title={tab.title}
                aria-current={tab.id === file.tab.id ? 'page' : undefined}
                disabled={google.busy || !!file.pendingWrite}
                style={{
                  paddingLeft: 'min(' + (8 + 12 * tab.depth) + 'px, 40%)',
                }}
                onClick={() => google.select(tab.id)}
              >
                <DocumentTextIcon className='inline-icon' />
                <span className='ellipsis'>{tab.title}</span>
              </button>
            </div>
          ))}
        </fieldset>
      )}
    </div>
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
  const saving = !paused && (g.saving || !!file.draft);
  const status = paused
    ? file.draft
      ? drive.changed
      : drive.paused
    : saving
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
            <GoogleDocsMark />
            <span className='ellipsis'>{file.doc.title}</span>
            <ChevronDown size={14} />
          </>
        }
      >
        <button
          type='button'
          disabled={g.busy || !g.connected || !file.metadata.canRename}
          onClick={g.rename}
        >
          <PenLine />
          {workspace.rename}
          {!file.metadata.canRename && <small>{drive.viewOnlyName}</small>}
        </button>
        <button
          disabled={g.busy || g.saving || !g.connected}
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
          {g.highlight && <Check />}
        </button>
        <hr />
        <button
          onClick={() =>
            window.open(
              googleUrl(file.doc.id, file.tab.id),
              '_blank',
              'noopener,noreferrer'
            )
          }
        >
          <GoogleDocsMark />
          {integrationMessages.viewGoogle}
          <ArrowUpRight />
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
        <hr />
        <button disabled={g.busy} onClick={g.close}>
          <X />
          {drive.close}
        </button>
        {g.connected ? (
          <button type='button' disabled={g.busy} onClick={g.settings}>
            <Settings />
            {drive.settings}
          </button>
        ) : (
          <button disabled={g.busy} onClick={g.reconnect}>
            <LogIn />
            {drive.reconnect}
          </button>
        )}
        <hr />
        {/* Keep the row when saving finishes, so the menu doesn't resize. */}
        <button
          className='danger'
          disabled={!file.draft || g.busy || g.saving}
          onClick={() => g.setConfirmDiscard(true)}
        >
          <Undo2 />
          {drive.discard}
          {g.saving ? (
            <small>
              <Loading>{drive.saving}</Loading>
            </small>
          ) : (
            !file.draft && <small>{drive.noEdits}</small>
          )}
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
        <span className='status-label'>
          {saving ? <Loading>{status}</Loading> : status}
        </span>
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

export function GoogleSetupLink() {
  return (
    <ExternalLink href='https://github.com/generaltranslation/gt.page/blob/main/apps/page/GOOGLE.md'>
      {drive.setup}
    </ExternalLink>
  );
}

export function GoogleFeedback({ google: g }: Props) {
  const { file } = g;
  if (!g.message && (!file || g.connected)) return null;
  return (
    <div className='google-feedback' role='alert'>
      <span>{g.message || drive.paused}</span>
      {g.message === googleErrors.setup && <GoogleSetupLink />}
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

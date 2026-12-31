import { useState } from 'react';
import { FilePlus, FolderOpen, History } from 'lucide-react';
import { ChoiceList, Loading, Modal } from '../editor/Surfaces';
import { locale } from '../editor/locale';
import { googleErrorMessage } from '../library/errors';
import { GoogleError } from '../library/googleClient';
import { integrationMessages } from '../library/messages.en-US';
import { isDesktop } from '../library/platform';
import { GoogleDocsMark } from './BrandMarks';
import { ConnectionButton } from './ConnectionButton';
import { ConnectionAction, disconnectAction } from './ConnectionActions';
import { driveErrors } from './errors';
import { dialog, drive, workspace } from './messages.en-US';
import type { GoogleAction, GoogleControls } from './useGoogleDocs';
import { useUnloadGuard } from './saveStatus';

export function GoogleConnection({ google }: { google?: GoogleControls }) {
  if (!google?.connected)
    return (
      <ConnectionButton
        mark={<GoogleDocsMark />}
        label={integrationMessages.connectGoogle}
        signIn={
          google?.cancelSignIn && {
            cancel: integrationMessages.cancelGoogle,
            label: isDesktop ? undefined : integrationMessages.connectingGoogle,
            onCancel: google.cancelSignIn,
          }
        }
        disabled={!google}
        busy={google?.busy && !google.cancelSignIn}
        busyLabel={drive.opening}
        onPrepare={google?.prepare}
        onClick={() => google?.open()}
      />
    );
  return (
    <ConnectionButton
      mark={<GoogleDocsMark />}
      label={drive.settings}
      busy={google.busy}
      onClick={google.settings}
    />
  );
}

export function GoogleDialogs({ google }: { google: GoogleControls }) {
  if (!google.action) return null;
  if (google.action.kind === 'settings')
    return <GoogleSettings google={google} error={google.action.error} />;
  return <GoogleDocumentDialog google={google} action={google.action} />;
}

export function GoogleSettings({
  google,
  error,
}: {
  google: Pick<
    GoogleControls,
    | 'open'
    | 'create'
    | 'recent'
    | 'disconnect'
    | 'closeAction'
    | 'busy'
    | 'connected'
  >;
  error?: string;
}) {
  // Revocation clears the local token even if Google cannot confirm it.
  // A session may also expire while a Drive request is in flight.
  if (!google.connected && !google.busy)
    return (
      <Modal
        title={drive.settings}
        titleIcon={<GoogleDocsMark />}
        command={drive.reconnect}
        dismiss={workspace.done}
        error={error}
        onClose={google.closeAction}
        onSubmit={google.open}
      />
    );

  return (
    <Modal
      title={drive.settings}
      titleIcon={<GoogleDocsMark />}
      subtitle={workspace.connected}
      dismiss={workspace.done}
      danger={disconnectAction(drive.disconnect, google.disconnect)}
      busy={google.busy}
      error={error}
      onClose={google.closeAction}
      onSubmit={google.open}
    >
      <div className='connection-actions' inert={google.busy}>
        <ConnectionAction icon={FolderOpen} label={drive.open} />
        <ConnectionAction
          icon={FilePlus}
          label={drive.new}
          onClick={google.create}
        />
        <ConnectionAction
          icon={History}
          label={drive.recent}
          onClick={google.recent}
        />
      </div>
    </Modal>
  );
}

export function GoogleDocumentDialog({
  google,
  action,
}: {
  google: Pick<GoogleControls, 'client' | 'session' | 'opened' | 'closeAction'>;
  action: Exclude<GoogleAction, { kind: 'settings' }>;
}) {
  const { client, session, closeAction: close } = google;
  const [text, setText] = useState(
    action.kind === 'rename' ? action.title : ''
  );
  const [selected, setSelected] = useState(
    () => session.snapshot().file?.doc.id ?? ''
  );
  const [created, setCreated] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useUnloadGuard(busy && action.kind !== 'recent');
  const name = text.trim();
  const current = session.snapshot().file?.doc.id;

  async function submit() {
    setBusy(true);
    setError('');
    let id = created;
    try {
      if (action.kind === 'rename') {
        await session.rename(action.id, name);
      } else {
        if (action.kind === 'recent') id = selected;
        else if (!id) {
          id = await client.create(name);
          // Creation succeeded. Retry only the open if Drive is slow to
          // expose the file, so a second click cannot create a duplicate.
          setCreated(id);
        }
        if (!id || !(await session.open(id))) throw new GoogleError('conflict');
        google.opened();
      }
      close();
    } catch (reason) {
      let message = googleErrorMessage(reason);
      if (action.kind === 'new' && reason instanceof GoogleError) {
        if (id && reason.code === 'missing') message = driveErrors.created;
        if (!id && reason.code === 'unavailable')
          message = driveErrors.createUnconfirmed;
      }
      setError(message);
      setBusy(false);
    }
  }

  if (action.kind === 'recent') {
    if (!action.files.length)
      return (
        <Modal
          title={drive.recent}
          command={drive.close}
          dismiss={null}
          onClose={close}
          onSubmit={close}
        >
          <p>{drive.noRecent}</p>
        </Modal>
      );
    const format = new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
    });
    return (
      <Modal
        size='medium'
        title={drive.recent}
        command={busy ? <Loading>{drive.opening}</Loading> : drive.chooseRecent}
        labels={[drive.opening, drive.chooseRecent]}
        busy={busy}
        error={error}
        disabled={!selected || selected === current}
        onClose={close}
        onSubmit={() => void submit()}
      >
        <p>{drive.recentHelp}</p>
        <ChoiceList
          label={drive.recent}
          value={selected}
          onChange={(id) => {
            if (busy) return;
            setSelected(id);
            setError('');
          }}
          options={action.files.map(({ id, title, modified }) => {
            const duplicate = action.files.some(
              (other) => other.id !== id && other.title === title
            );
            const context = duplicate
              ? modified === undefined
                ? id.slice(-8)
                : format.format(modified)
              : undefined;
            return {
              value: id,
              label: title,
              icon: <GoogleDocsMark />,
              note: id === current ? drive.current : context,
              context,
            };
          })}
        />
      </Modal>
    );
  }

  const rename = action.kind === 'rename';
  const command = rename
    ? workspace.rename
    : created
      ? drive.chooseRecent
      : drive.create;
  const pending = rename
    ? drive.renaming
    : created
      ? drive.opening
      : drive.creating;
  return (
    <Modal
      title={drive[action.kind]}
      command={busy ? <Loading>{pending}</Loading> : command}
      labels={
        rename
          ? [workspace.rename, drive.renaming]
          : [drive.create, drive.creating, drive.chooseRecent, drive.opening]
      }
      error={error}
      busy={busy}
      status={created ? drive.created : ''}
      disabled={!name || (rename && name === action.title)}
      onClose={close}
      onSubmit={() => void submit()}
    >
      <input
        aria-label={dialog.name}
        autoComplete='off'
        placeholder={dialog.name}
        value={text}
        disabled={busy || !!created}
        onChange={(event) => {
          setText(event.target.value);
          setError('');
        }}
      />
    </Modal>
  );
}

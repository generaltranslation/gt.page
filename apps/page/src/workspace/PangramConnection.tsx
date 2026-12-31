import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '../editor/Surfaces';
import { ConnectionButton } from './ConnectionButton';
import { PangramMark } from './BrandMarks';
import {
  ConnectionSetting,
  ConnectionSwitch,
  disconnectAction,
} from './ConnectionActions';
import { pangramDialog as t, workspace } from './messages.en-US';
import type { PangramAccount } from './usePangram';

export function PangramConnection({ account }: { account?: PangramAccount }) {
  const [open, setOpen] = useState(false);
  if (open && !account?.connected) setOpen(false);
  const connected = account?.connected;
  return (
    <>
      {/* One button for both states, so closing setup can return focus to it. */}
      <ConnectionButton
        mark={<PangramMark />}
        label={connected ? t.settings : t.connect}
        disabled={!account}
        busy={account?.busy}
        busyLabel={connected ? undefined : t.connect}
        signIn={
          account?.pending && {
            cancel: t.cancelLogin,
            onCancel: account.end,
          }
        }
        error={connected || account?.setup.open ? undefined : account?.error}
        onClick={() => {
          if (connected) setOpen(true);
          else account?.connect();
        }}
      />
      {open &&
        account &&
        createPortal(
          <PangramDialog
            account={account}
            close={() => {
              account.clearError();
              setOpen(false);
            }}
          />,
          document.body
        )}
    </>
  );
}

export function PangramDialog({
  account,
  close,
}: {
  account: PangramAccount;
  close: () => void;
}) {
  const { busy, error, problem, unavailable, update } = account;
  const [enabled, setEnabled] = useState(account.enabled);
  const changed = enabled !== account.enabled;

  async function save() {
    if (changed && (await update(enabled ? 'enable' : 'disable'))) close();
  }

  async function disconnect() {
    if (await update('logout')) close();
  }

  return (
    <Modal
      size='medium'
      title={t.settings}
      titleIcon={<PangramMark />}
      subtitle={workspace.connected}
      command={t.save}
      disabled={!changed}
      busy={busy}
      error={error || problem || unavailable}
      onClose={close}
      onSubmit={() => void save()}
      danger={disconnectAction(t.disconnect, () => void disconnect())}
    >
      <ConnectionSetting
        label={<h3>{t.document}</h3>}
        control={
          <button
            type='button'
            className='outline-button'
            disabled={busy || !account.scanning}
            onClick={account.stop}
          >
            {t.cancel}
          </button>
        }
      >
        <p>{t.cancelHelp}</p>
      </ConnectionSetting>
      <ConnectionSwitch
        label={t.automatic}
        help={t.scope}
        checked={enabled}
        disabled={busy || (!!unavailable && !account.enabled)}
        onChange={setEnabled}
      />
    </Modal>
  );
}

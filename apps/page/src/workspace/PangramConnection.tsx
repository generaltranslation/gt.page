import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Loading, Modal } from '../editor/Surfaces';
import { BrowserSignIn } from './BrowserSignIn';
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
  const message =
    account?.error ||
    (account?.scanning ? <Loading>{t.checking}</Loading> : account?.message);
  return (
    <>
      {/* One button for both states, so closing setup can return focus to it. */}
      <BrowserSignIn
        mark={<PangramMark />}
        label={connected ? t.settings : t.connect}
        cancel={t.cancelLogin}
        disabled={!account}
        busy={account?.busy}
        pending={account?.pending}
        error={connected || account?.setup.open ? undefined : account?.error}
        onConnect={() => {
          if (!connected) return account?.connect();
          account.clearError();
          setOpen(true);
        }}
        onCancel={() => account?.end()}
      />
      {connected && !open && message && (
        <div className='assistant-help'>
          <output>{message}</output>
        </div>
      )}
      {open &&
        account &&
        createPortal(
          <PangramDialog account={account} close={() => setOpen(false)} />,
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
  const { busy, error, unavailable, update } = account;
  const [enabled, setEnabled] = useState(account.enabled);
  const changed = enabled !== account.enabled;
  const running = account.scanning;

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
      error={error || unavailable}
      onClose={close}
      onSubmit={() => void save()}
      danger={disconnectAction(t.disconnect, () => void disconnect())}
    >
      <ConnectionSetting
        label={<h3>{t.document}</h3>}
        control={
          <div className='connection-buttons'>
            {running && (
              <button type='button' disabled={busy} onClick={account.stop}>
                {t.cancel}
              </button>
            )}
            <button
              type='button'
              className='outline-button'
              disabled={busy || changed || running || !!unavailable}
              onClick={() => {
                account.scan();
                close();
              }}
            >
              {t.submit}
            </button>
          </div>
        }
      >
        <p>{t.consent}</p>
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

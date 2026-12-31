import type { ReactNode } from 'react';
import { Loading, Modal } from '../editor/Surfaces';
import { ChatGPTMark, PangramMark } from './BrandMarks';
import { ConnectionSwitch } from './ConnectionActions';
import {
  chatGPTAccount,
  connectionSetup as t,
  pangramDialog,
  workspace,
} from './messages.en-US';
import type { ChatGPTAccount } from './useChatGPT';
import type { ConnectionSetup } from './useConnectionSetup';
import type { PangramAccount } from './usePangram';

export function ConnectionSetups({
  chatgpt,
  pangram,
}: {
  chatgpt?: ChatGPTAccount;
  pangram: PangramAccount;
}) {
  if (chatgpt?.setup.open) {
    const { status, setup, busy } = chatgpt;
    return (
      <SetupDialog
        title={workspace.connectChatGPT}
        mark={<ChatGPTMark />}
        account={status?.email}
        label={chatGPTAccount.automatic}
        help={chatGPTAccount.setup}
        later={chatGPTAccount.setupOff}
        connected={!!status?.connected}
        pending={busy || !!status?.pending}
        error={busy ? '' : chatgpt.error || status?.notice}
        setup={setup}
        disconnect={{
          label: workspace.disconnect,
          name: chatGPTAccount.disconnect,
        }}
        cancel={{ label: t.cancel, name: chatGPTAccount.cancelLogin }}
        retry={() => chatgpt.connect()}
        end={chatgpt.end}
      />
    );
  }
  if (pangram.setup.open) {
    const { connected, busy, pending, error, setup } = pangram;
    return (
      <SetupDialog
        title={pangramDialog.connect}
        mark={<PangramMark />}
        label={pangramDialog.automatic}
        help={pangramDialog.setup}
        later={pangramDialog.setupOff}
        connected={connected}
        pending={busy || pending}
        error={busy ? '' : error}
        setup={setup}
        disconnect={{
          label: workspace.disconnect,
          name: pangramDialog.disconnect,
        }}
        cancel={{ label: t.cancel, name: pangramDialog.cancelLogin }}
        retry={pangram.connect}
        end={pangram.end}
      />
    );
  }
  return null;
}

type Exit = { label: string; name: string };

export function SetupDialog({
  title,
  mark,
  account,
  label,
  help,
  later,
  connected,
  pending,
  error,
  setup,
  disconnect,
  cancel,
  retry,
  end,
}: {
  title: string;
  mark: ReactNode;
  account?: string;
  label: string;
  help: string;
  later: string;
  connected: boolean;
  pending: boolean;
  error?: string;
  setup: ConnectionSetup;
  disconnect: Exit;
  cancel: Exit;
  retry: () => void;
  // Stops the sign-in, or disconnects once it has finished.
  end: () => void;
}) {
  const failed = !connected && !pending;
  return (
    <Modal
      size='medium'
      title={title}
      titleIcon={mark}
      subtitle={
        connected ? (
          (account ?? workspace.connected)
        ) : failed ? (
          t.failed
        ) : (
          <Loading>{workspace.finishSignIn}</Loading>
        )
      }
      command={failed ? t.retry : workspace.done}
      labels={[workspace.done, t.retry]}
      // Every way out of the window keeps the choice, so one button is enough.
      dismiss={failed ? undefined : null}
      danger={
        failed
          ? undefined
          : { ...(connected ? disconnect : cancel), onClick: end }
      }
      error={error}
      onClose={setup.leave}
      onSubmit={failed ? retry : setup.leave}
    >
      <ConnectionSwitch
        label={label}
        help={help}
        checked={setup.on}
        onChange={setup.choose}
      >
        <p aria-live='polite'>{setup.on ? t.on : later}</p>
      </ConnectionSwitch>
    </Modal>
  );
}

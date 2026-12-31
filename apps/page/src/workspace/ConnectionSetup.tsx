import type { ReactNode } from 'react';
import { Modal } from '../editor/Surfaces';
import { ChatGPTMark, PangramMark } from './BrandMarks';
import { ConnectionSwitch, disconnectAction } from './ConnectionActions';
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
    return (
      <SetupDialog
        key='chatgpt'
        title={workspace.connectChatGPT}
        mark={<ChatGPTMark />}
        account={chatgpt.status?.email}
        label={chatGPTAccount.automatic}
        help={chatGPTAccount.setup}
        later={chatGPTAccount.setupOff}
        setup={chatgpt.setup}
        disconnect={chatGPTAccount.disconnect}
        end={chatgpt.end}
      />
    );
  }
  if (pangram.setup.open) {
    return (
      <SetupDialog
        key='pangram'
        title={pangramDialog.connect}
        mark={<PangramMark />}
        label={pangramDialog.automatic}
        help={pangramDialog.setup}
        later={pangramDialog.setupOff}
        setup={pangram.setup}
        disconnect={pangramDialog.disconnect}
        end={pangram.end}
      />
    );
  }
  return null;
}

function SetupDialog({
  title,
  mark,
  account,
  label,
  help,
  later,
  setup,
  disconnect,
  end,
}: {
  title: string;
  mark: ReactNode;
  account?: string;
  label: string;
  help: string;
  later: string;
  setup: ConnectionSetup;
  disconnect: string;
  end: () => void;
}) {
  return (
    <Modal
      size='medium'
      title={title}
      titleIcon={mark}
      subtitle={account ?? workspace.connected}
      command={workspace.done}
      // Every way out of the window keeps the choice, so one button is enough.
      dismiss={null}
      danger={disconnectAction(disconnect, end)}
      onClose={setup.leave}
      onSubmit={setup.leave}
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

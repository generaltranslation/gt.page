import { useEffect, useEffectEvent, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChoiceList, Loading, Modal } from '../editor/Surfaces';
import { formatMessage, userMessage } from '../editor/locale';
import {
  chatGPTModels,
  type ChatGPTAction,
  type ChatGPTStatus,
} from '../library/chatgpt';
import { writingModels } from '../library/chatgptModels';
import { chatErrors } from '../remix/errors';
import { BrowserSignIn } from './BrowserSignIn';
import { ChatGPTMark } from './BrandMarks';
import { ConnectionSwitch, disconnectAction } from './ConnectionActions';
import { ExternalLink } from './ExternalLink';
import { chatGPTAccount as t, workspace } from './messages.en-US';
import type { ChatGPTAccount } from './useChatGPT';

const usage = (
  <ExternalLink href='https://chatgpt.com/settings/usage'>
    {t.manage}
  </ExternalLink>
);

export function ChatGPTConnection({ account }: { account?: ChatGPTAccount }) {
  const status = account?.status;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A saved connection can label the row before the profile is unlocked.
  const unlocked = status?.connected && !status.deferred;
  if (open && !unlocked) setOpen(false);

  async function run(action: ChatGPTAction) {
    if (!account || busy) return;
    setBusy(true);
    setError('');
    account.clearError();
    try {
      if (action.action === 'login') {
        // A startup hint may describe a locked profile. Only a click can unlock it.
        const current =
          !status || status.deferred ? await account.refresh() : status;
        if (current.connected) setOpen(true);
        else if (!current.pending) account.connect(action.newAccount);
      } else {
        const next = await account.update(action);
        if (!next.notice) setOpen(false);
      }
    } catch (reason) {
      setError(userMessage(reason, chatErrors.connection));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <BrowserSignIn
        mark={<ChatGPTMark />}
        label={status?.connected ? t.settings : workspace.connectChatGPT}
        cancel={t.cancelLogin}
        title={status?.email ?? status?.savedEmail}
        disabled={!account}
        busy={busy || account?.busy}
        pending={status?.pending}
        error={
          open || account?.setup.open
            ? undefined
            : error || account?.error || status?.notice
        }
        onConnect={() => void run({ action: 'login' })}
        onCancel={() => account?.end()}
      />
      {status?.savedEmail && !status.pending && !status.connected && (
        <div className='assistant-help'>
          <span>{status.savedEmail}</span>
          <button
            type='button'
            disabled={busy}
            onClick={() => void run({ action: 'login', newAccount: true })}
          >
            {t.another}
          </button>
        </div>
      )}
      {open &&
        account &&
        unlocked &&
        createPortal(
          <ModelSettings
            account={account}
            status={status}
            close={() => {
              setOpen(false);
              setError('');
            }}
            error={error}
            busy={busy}
            run={(action) => void run(action)}
          />,
          document.body
        )}
    </>
  );
}

type SettingsProps = {
  account: ChatGPTAccount;
  close: () => void;
  status: ChatGPTStatus;
  busy: boolean;
  error: string;
  run: (action: ChatGPTAction) => void;
};
type Catalog = Awaited<ReturnType<typeof chatGPTModels>>;

function ModelSettings({ account, ...props }: SettingsProps) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const refresh = useEffectEvent(account.refresh);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Keep pause and disconnect available if the model list is slow.
    void chatGPTModels(
      AbortSignal.any([signal, AbortSignal.timeout(8000)])
    ).then(
      (result) => {
        if (!signal.aborted) setCatalog(result);
      },
      (reason: unknown) => {
        if (signal.aborted) return;
        setError(userMessage(reason, chatErrors.models));
        // A revoked session needs a new sign-in instead of a model choice.
        void refresh().catch(() => {});
      }
    );
    return () => controller.abort();
  }, [attempt]);
  if (!catalog && !error)
    return (
      <output className='warning'>
        <Loading>{t.loading}</Loading>{' '}
        <button type='button' onClick={props.close}>
          {workspace.dismiss}
        </button>
      </output>
    );
  return (
    <ChatGPTSettings
      {...props}
      catalog={catalog}
      error={props.error || error}
      reload={() => {
        setError('');
        retry(attempt + 1);
      }}
    />
  );
}

export function ChatGPTSettings({
  status,
  close,
  busy,
  error,
  run,
  catalog,
  reload,
}: Omit<SettingsProps, 'account'> & {
  catalog?: Catalog;
  reload: () => void;
}) {
  const [enabled, setEnabled] = useState(status.enabled);
  const [model, setModel] = useState(status.model);
  const choices = writingModels(catalog?.models ?? []);
  const current = catalog?.models.find(({ id }) => id === catalog.defaultModel);
  const automatic = choices.find(({ id }) => id === current?.id);
  const options = [
    {
      value: '',
      label: current
        ? formatMessage(current.default ? t.resolved : t.automaticModel, {
            model: current.name,
          })
        : t.default,
      note: automatic?.family && t.cost[automatic.family],
    },
    ...choices
      .filter(({ id }) => id !== current?.id)
      .map(({ id, name, family }) => ({
        value: id,
        label: name,
        note: family && t.cost[family],
      })),
  ];
  // An existing pin can coincide with Automatic or outlive the shortlist.
  // Keep it until the writer explicitly chooses a replacement.
  const pinned =
    status.model && !options.some((item) => item.value === status.model);
  const saved = catalog?.models.find(({ id }) => id === status.model);
  return (
    <Modal
      size='medium'
      title={t.settings}
      titleIcon={<ChatGPTMark />}
      subtitle={status.email ?? workspace.connected}
      command={t.save}
      busy={busy}
      disabled={enabled === status.enabled && model === status.model}
      error={error || status.notice}
      onClose={close}
      danger={disconnectAction(t.disconnect, () => run({ action: 'logout' }))}
      onSubmit={() => run({ action: 'settings', enabled, model })}
    >
      <ConnectionSwitch
        label={t.automatic}
        help={t.scope}
        checked={enabled}
        disabled={busy}
        onChange={setEnabled}
      >
        {usage}
      </ConnectionSwitch>
      <div className='connection-setting'>
        <h3>{t.model}</h3>
        {catalog ? (
          <>
            {pinned && (
              <p>
                {formatMessage(saved ? t.pinned : t.unavailable, {
                  model: saved?.name ?? status.model,
                })}
              </p>
            )}
            <ChoiceList
              label={t.model}
              value={model}
              onChange={(value) => {
                if (!busy) setModel(value);
              }}
              options={options}
            />
          </>
        ) : (
          <button
            type='button'
            className='link-button'
            disabled={busy}
            onClick={reload}
          >
            {t.reload}
          </button>
        )}
      </div>
    </Modal>
  );
}

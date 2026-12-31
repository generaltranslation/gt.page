import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChoiceList, Modal } from '../editor/Surfaces';
import { formatMessage, userMessage } from '../editor/locale';
import {
  chatGPTModels,
  type ChatGPTAction,
  type ChatGPTStatus,
} from '../library/chatgpt';
import { writingModels } from '../library/chatgptModels';
import { chatErrors } from '../remix/errors';
import { ConnectionButton } from './ConnectionButton';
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

type Catalog = Awaited<ReturnType<typeof chatGPTModels>>;
type Settings = 'loading' | { catalog: Catalog } | { error: string };

export function ChatGPTConnection({ account }: { account?: ChatGPTAccount }) {
  const status = account?.status;
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A saved connection can label the row before the profile is unlocked.
  const unlocked = status?.connected && !status.deferred;
  if (settings && !unlocked) setSettings(undefined);

  const loading = settings === 'loading';
  const refresh = account?.refresh;
  useEffect(() => {
    if (!loading) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Keep pause and disconnect available if the model list is slow.
    void chatGPTModels(
      AbortSignal.any([signal, AbortSignal.timeout(8000)])
    ).then(
      (catalog) => {
        if (!signal.aborted) setSettings({ catalog });
      },
      (reason: unknown) => {
        if (signal.aborted) return;
        setSettings({ error: userMessage(reason, chatErrors.models) });
        // A revoked session needs a new sign-in instead of a model choice.
        void refresh?.().catch(() => {});
      }
    );
    return () => controller.abort();
  }, [loading, refresh]);

  function close() {
    setSettings(undefined);
    setError('');
  }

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
        if (current.connected) setSettings('loading');
        else if (!current.pending) account.connect(action.newAccount);
      } else {
        const next = await account.update(action);
        if (!next.notice) close();
      }
    } catch (reason) {
      setError(userMessage(reason, chatErrors.connection));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ConnectionButton
        mark={<ChatGPTMark />}
        label={status?.connected ? t.settings : workspace.connectChatGPT}
        title={loading ? t.loading : (status?.email ?? status?.savedEmail)}
        disabled={!account}
        busy={loading || busy || account?.busy}
        busyLabel={status?.connected ? undefined : workspace.connectChatGPT}
        signIn={
          account &&
          status?.pending && {
            cancel: t.cancelLogin,
            onCancel: account.end,
          }
        }
        error={
          settings || account?.setup.open
            ? undefined
            : error || account?.error || status?.notice
        }
        onClick={() => void run({ action: 'login' })}
        onEscape={loading ? close : undefined}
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
      {settings &&
        !loading &&
        unlocked &&
        createPortal(
          <ChatGPTSettings
            status={status}
            close={close}
            catalog={'catalog' in settings ? settings.catalog : undefined}
            error={error || ('error' in settings ? settings.error : '')}
            busy={busy}
            run={(action) => void run(action)}
            reload={() => setSettings('loading')}
          />,
          document.body
        )}
    </>
  );
}

type SettingsProps = {
  close: () => void;
  status: ChatGPTStatus;
  busy: boolean;
  error: string;
  run: (action: ChatGPTAction) => void;
  catalog?: Catalog;
  reload: () => void;
};

export function ChatGPTSettings({
  status,
  close,
  busy,
  error,
  run,
  catalog,
  reload,
}: SettingsProps) {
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

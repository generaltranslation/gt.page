import { connectionErrors } from './errors';
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import type { DesktopLink } from '../remix/useDesktop';
import { integrationMessages } from '../library/messages.en-US';
import type { GoogleControls } from './useGoogleDocs';
import { ChatGPTMark, GoogleDocsMark } from './BrandMarks';
import { drive, workspace, chatgpt as t } from './messages.en-US';

type Props = {
  google?: Pick<
    GoogleControls,
    'busy' | 'saving' | 'connected' | 'open' | 'disconnect' | 'prepare'
  >;
  desktop?: DesktopLink;
  safe: boolean;
};

export function Connections({ google, desktop, safe }: Props) {
  return (
    <div className='library-connections'>
      <div className='google-open'>
        <button
          type='button'
          disabled={google?.busy}
          onPointerEnter={google?.prepare}
          onFocus={google?.prepare}
          onClick={google?.open}
        >
          <GoogleDocsMark />
          {google?.busy && !google.saving
            ? drive.opening
            : google?.connected
              ? drive.open
              : integrationMessages.connectGoogle}
        </button>
        {google?.connected && (
          <button
            type='button'
            title={drive.disconnect}
            aria-label={drive.disconnect}
            disabled={google.busy}
            onClick={google.disconnect}
          >
            <LogOut size={14} />
          </button>
        )}
      </div>
      {!safe && <ChatGPTConnection {...desktop} />}
    </div>
  );
}

function ChatGPTConnection({
  connection,
  connect,
  disconnect,
}: Partial<DesktopLink>) {
  const [feedback, setFeedback] = useState('');
  const status = connection?.status;

  function open() {
    setFeedback('');
    if (connection?.status === 'waiting')
      location.assign(connection.launch.href);
    else connect?.(t.chatPrompt);
  }

  async function copyPrompt() {
    if (!connection) return;
    try {
      await navigator.clipboard.writeText(connection.launch.prompt);
      setFeedback(t.copied);
    } catch {
      setFeedback(connectionErrors.failedCopy);
    }
  }

  return (
    <>
      <button
        type='button'
        onClick={status === 'connected' ? disconnect : open}
        disabled={status === 'connecting'}
      >
        <ChatGPTMark />
        {status === 'connected' ? t.disconnectChat : workspace.connectChatGPT}
      </button>
      {status && (
        <div className='assistant-help'>
          <output>
            {status === 'failed' ? connectionErrors.failed : t[status]}
          </output>
          {(status === 'waiting' || status === 'opened') && (
            <>
              <button type='button' onClick={() => void copyPrompt()}>
                {t.copyPrompt}
              </button>
              <output>{feedback}</output>
            </>
          )}
          {status !== 'connected' && (
            <button type='button' onClick={disconnect}>
              {t.cancel}
            </button>
          )}
        </div>
      )}
    </>
  );
}

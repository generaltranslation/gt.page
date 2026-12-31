import { useState, useTransition } from 'react';
import { Loading } from '../editor/Surfaces';
import { ConnectionButton } from './ConnectionButton';
import { isDesktop } from '../library/platform';
import type { GoogleControls } from './useGoogleDocs';
import { GoogleConnection } from './GoogleConnection';
import { GitHubMark } from './BrandMarks';
import { DownloadPage } from './DownloadPage';
import { ChatGPTConnection } from './ChatGPTConnection';
import { PangramConnection } from './PangramConnection';
import type { ChatGPTAccount } from './useChatGPT';
import type { PangramAccount } from './usePangram';
import type { GitHubSync } from './useGitHubSync';
import type { GitAction } from './GitHubDialogs';
import { formatMessage, locale } from '../editor/locale';
import { gitSync, gitAccount as git } from './messages.en-US';

type Props = {
  google?: GoogleControls;
  github?: {
    login?: string;
    sync: GitHubSync;
    go: (action: GitAction) => void;
  };
  account?: ChatGPTAccount;
  pangram?: PangramAccount;
  safe: boolean;
};

export function Connections({ google, github, account, pangram, safe }: Props) {
  return (
    <div className='library-connections'>
      {!isDesktop && <DownloadPage />}
      <GoogleConnection google={google} />
      {isDesktop && (
        <>
          <GitHubConnection github={github} busy={google?.busy ?? false} />
          {!safe && (
            <>
              <ChatGPTConnection account={account} />
              <PangramConnection account={pangram} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function GitHubConnection({
  github,
  busy,
}: {
  github: Props['github'];
  busy: boolean;
}) {
  const sync = github?.sync;
  const login = github?.login;
  const [opening, startOpening] = useTransition();
  const [opened, setOpened] = useState(false);
  function open() {
    if (!login) return github?.go('open');
    // Only the first open can suspend on the dialog bundle. On subsequent
    // opens, focus the first action immediately for the next key press.
    if (opened) return github.go('account');
    startOpening(() => {
      setOpened(true);
      github.go('account');
    });
  }
  return (
    <>
      <ConnectionButton
        mark={<GitHubMark />}
        label={login ? git.settings : git.connect}
        disabled={!github || busy || sync?.pushing}
        busy={opening}
        onClick={open}
        title={login && '@' + login}
      />
      {login &&
        sync?.workspace &&
        (sync.pushing || sync.pending || sync.last || sync.error) && (
          <div className='assistant-help'>
            <output aria-label={gitSync.status}>
              {sync.pushing ? (
                <Loading>{gitSync.working}</Loading>
              ) : (
                sync.error ||
                (sync.pending
                  ? gitSync.pending
                  : sync.last &&
                    formatMessage(gitSync.last, {
                      time: sync.last.toLocaleTimeString(locale, {
                        hour: 'numeric',
                        minute: '2-digit',
                      }),
                    }))
              )}
            </output>
          </div>
        )}
    </>
  );
}

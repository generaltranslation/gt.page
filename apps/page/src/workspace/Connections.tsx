import { Loading } from '../editor/Surfaces';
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
  return (
    <>
      <button
        type='button'
        disabled={!github || busy || sync?.pushing}
        onClick={() => github?.go(login ? 'account' : 'open')}
        title={login && '@' + login}
      >
        <GitHubMark />
        {login ? git.settings : git.connect}
      </button>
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

import { Download as DownloadIcon } from 'lucide-react';
import { Loading } from '../editor/Surfaces';
import { downloadHref } from '../library/downloads';
import { isDesktop } from '../library/platform';
import type { GoogleControls } from './useGoogleDocs';
import { GoogleConnection } from './GoogleConnection';
import {
  AppleMark,
  ChatGPTMark,
  GitHubMark,
  LinuxMark,
  PangramMark,
  WindowsMark,
} from './BrandMarks';
import { ChatGPTConnection } from './ChatGPTConnection';
import { PangramConnection } from './PangramConnection';
import type { ChatGPTAccount } from './useChatGPT';
import type { PangramAccount } from './usePangram';
import type { GitHubSync } from './useGitHubSync';
import { useDownload } from './useDownload';
import type { GitAction } from './GitHubDialogs';
import { formatMessage, locale } from '../editor/locale';
import { workspace, gitSync, gitAccount as git } from './messages.en-US';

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

const downloadButtons = {
  macos: { Mark: AppleMark, label: workspace.downloadMac },
  windows: { Mark: WindowsMark, label: workspace.downloadWindows },
  linux: { Mark: LinuxMark, label: workspace.downloadLinux },
  all: { Mark: DownloadIcon, label: workspace.downloadPage },
};

export function DownloadPage({ inline = false }: { inline?: boolean }) {
  const target = useDownload();
  const platform =
    target === 'macos' || target === 'windows'
      ? target
      : target
        ? 'linux'
        : 'all';
  const { Mark, label } = downloadButtons[platform];
  return (
    <a
      className={inline ? 'download-link' : 'download-page'}
      href={downloadHref(target)}
      data-platform={platform}
      title={workspace.desktopHelp}
      target='_blank'
      rel='noopener noreferrer'
    >
      {inline ? (
        workspace.downloadPage
      ) : (
        <>
          <Mark size={16} aria-hidden='true' />
          <span>{label}</span>
          <small aria-hidden='true'>
            {workspace.connect}
            <ChatGPTMark />
            <GitHubMark />
            <PangramMark />
          </small>
        </>
      )}
    </a>
  );
}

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

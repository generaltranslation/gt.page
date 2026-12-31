import { Download as DownloadIcon } from 'lucide-react';
import {
  createContext,
  use,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Modal } from '../editor/Surfaces';
import {
  downloadHref,
  downloadPlatform,
  installerFormat,
  type Download,
} from '../library/downloads';
import {
  AppleMark,
  ChatGPTMark,
  GitHubMark,
  LinuxMark,
  PangramMark,
  WindowsMark,
} from './BrandMarks';
import { ExternalLink } from './ExternalLink';
import { downloads, workspace } from './messages.en-US';
import { RequestedDownload, useDownload } from './useDownload';

const downloadButtons = {
  macos: { Mark: AppleMark, label: workspace.downloadMac },
  windows: { Mark: WindowsMark, label: workspace.downloadWindows },
  linux: { Mark: LinuxMark, label: workspace.downloadLinux },
  all: { Mark: DownloadIcon, label: workspace.downloadPage },
};

type Guide = { target: Download; fromList?: boolean };
const Install = createContext<((file: Guide) => void) | undefined>(undefined);

export function useInstallGuide(source: 'button' | 'list') {
  const install = use(Install);
  return (event: MouseEvent<HTMLAnchorElement>, target?: Download) => {
    if (
      target &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.metaKey
    )
      install?.({ target, fromList: source === 'list' });
  };
}

// Keep the instructions open even if a resize hides the Library. A missing
// installer opens the downloads page in a new tab without disturbing this one.
export function DownloadGuide({
  request,
  children,
}: {
  request?: { target?: Download; available: Download[] };
  children: ReactNode;
}) {
  const [file, setFile] = useState<Guide>();
  const close = () => setFile(undefined);
  return (
    <RequestedDownload value={request?.target}>
      <Install
        value={(guide) => {
          if (guide.fromList || request?.available.includes(guide.target))
            setFile(guide);
        }}
      >
        {children}
      </Install>
      {file && <InstallGuide {...file} close={close} />}
    </RequestedDownload>
  );
}

export function InstallGuide({
  target,
  fromList,
  close,
}: Guide & { close: () => void }) {
  const platform = downloadPlatform(target);
  const { Mark } = downloadButtons[platform];
  return (
    <Modal
      title={downloads.install[platform]}
      titleIcon={<Mark />}
      illustration='/celsus.png'
      size='medium'
      command={workspace.done}
      dismiss={null}
      onClose={close}
      onSubmit={close}
    >
      <p>{downloads.instructions[installerFormat(target)]}</p>
      {!fromList && (
        <ExternalLink href={downloadHref()}>{downloads.all}</ExternalLink>
      )}
    </Modal>
  );
}

export function DownloadPage({
  variant = 'library',
}: {
  variant?: 'library' | 'inline' | 'header';
}) {
  const inline = variant === 'inline';
  const target = useDownload();
  const install = useInstallGuide('button');
  const platform = target ? downloadPlatform(target) : 'all';
  const { Mark, label } = downloadButtons[platform];
  return (
    <a
      className={inline ? 'download-link' : 'download-page'}
      href={downloadHref(target)}
      data-platform={platform}
      title={variant === 'header' ? undefined : workspace.desktopHelp}
      target='_blank'
      rel='noopener noreferrer'
      onClick={(event) => install(event, target)}
    >
      {inline ? (
        workspace.downloadPage
      ) : (
        <>
          <Mark size={16} aria-hidden='true' />
          <span>{label}</span>
          {variant === 'library' && (
            <small aria-hidden='true'>
              {workspace.connect}
              <ChatGPTMark />
              <GitHubMark />
              <PangramMark />
            </small>
          )}
        </>
      )}
    </a>
  );
}

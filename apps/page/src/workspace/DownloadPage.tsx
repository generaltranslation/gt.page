import { Download as DownloadIcon } from 'lucide-react';
import { downloadHref } from '../library/downloads';
import {
  AppleMark,
  ChatGPTMark,
  GitHubMark,
  LinuxMark,
  PangramMark,
  WindowsMark,
} from './BrandMarks';
import { workspace } from './messages.en-US';
import { useDownload } from './useDownload';

const downloadButtons = {
  macos: { Mark: AppleMark, label: workspace.downloadMac },
  windows: { Mark: WindowsMark, label: workspace.downloadWindows },
  linux: { Mark: LinuxMark, label: workspace.downloadLinux },
  all: { Mark: DownloadIcon, label: workspace.downloadPage },
};

export function DownloadPage({
  variant = 'library',
}: {
  variant?: 'library' | 'inline' | 'header';
}) {
  const inline = variant === 'inline';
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
      title={variant === 'header' ? undefined : workspace.desktopHelp}
      target='_blank'
      rel='noopener noreferrer'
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

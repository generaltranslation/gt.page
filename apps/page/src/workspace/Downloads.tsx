import { ArrowDownToLine } from 'lucide-react';
import {
  downloadHref,
  downloadPlatform,
  installerFormat,
  type Download,
} from '../library/downloads';
import { AppleMark, LinuxMark, WindowsMark } from './BrandMarks';
import { useInstallGuide } from './DownloadPage';
import { LegalLinks } from './LegalLinks';
import { downloads, workspace } from './messages.en-US';

const platforms = [
  { name: 'macOS', Mark: AppleMark, platform: 'macos' },
  { name: 'Windows', Mark: WindowsMark, platform: 'windows' },
  { name: 'Linux', Mark: LinuxMark, platform: 'linux' },
] as const;

export function Downloads({ available }: { available: Download[] }) {
  const install = useInstallGuide('list');
  return (
    <main className='downloads'>
      <div>
        <a href='/' className='identity'>
          gt.page
        </a>
        <h1>{workspace.downloadPage}</h1>
        <p>{available.length ? downloads.choose : downloads.empty}</p>
        {platforms.map(({ name, Mark, platform }) => {
          const files = available.filter(
            (target) => downloadPlatform(target) === platform
          );
          if (!files.length) return null;
          const formats = new Set(files.map(installerFormat));
          return (
            <section key={name}>
              <h2>
                <Mark />
                {name}
              </h2>
              <div>
                {Array.from(formats, (format) => (
                  <div key={format}>
                    {files
                      .filter((target) => installerFormat(target) === format)
                      .map((target) => (
                        <a
                          key={target}
                          href={downloadHref(target)}
                          onClick={(event) => install(event, target)}
                        >
                          <ArrowDownToLine size={14} aria-hidden='true' />
                          {downloads.formats[target]}
                        </a>
                      ))}
                    <p>{downloads.instructions[format]}</p>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        <footer>
          <a href='/'>{downloads.open}</a>
          <a href='https://github.com/generaltranslation/gt.page#run-gt-page'>
            {downloads.build}
          </a>
          <LegalLinks />
        </footer>
      </div>
    </main>
  );
}

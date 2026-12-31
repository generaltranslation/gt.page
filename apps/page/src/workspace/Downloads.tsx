import { ArrowDownToLine } from 'lucide-react';
import { downloadHref, type Download } from '../library/downloads';
import { AppleMark, LinuxMark, WindowsMark } from './BrandMarks';
import { LegalLinks } from './LegalLinks';
import { downloads, workspace } from './messages.en-US';

const platforms = [
  { name: 'macOS', Mark: AppleMark, targets: ['macos'] },
  { name: 'Windows', Mark: WindowsMark, targets: ['windows'] },
  {
    name: 'Linux',
    Mark: LinuxMark,
    targets: ['linux-x64', 'linux-x64-deb', 'linux-arm64', 'linux-arm64-deb'],
  },
] as const;

export function Downloads({ available }: { available: Download[] }) {
  return (
    <main className='downloads'>
      <div>
        <a href='/' className='identity'>
          gt.page
        </a>
        <h1>{workspace.downloadPage}</h1>
        <p>{available.length ? downloads.choose : downloads.empty}</p>
        {platforms.map(({ name, Mark, targets }) => {
          const files = targets.filter((target) => available.includes(target));
          if (!files.length) return null;
          return (
            <section key={name}>
              <h2>
                <Mark />
                {name}
              </h2>
              <div>
                {files.map((target) => (
                  <a key={target} href={downloadHref(target)}>
                    <ArrowDownToLine size={14} aria-hidden='true' />
                    {downloads.formats[target]}
                  </a>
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

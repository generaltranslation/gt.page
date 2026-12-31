import { version as graderVersion } from '../../../../packages/grader/package.json';
import { version } from '../../package.json';
import { Modal } from '../editor/Surfaces';
import { ExternalLink } from './ExternalLink';
import { legalUrl } from './LegalLinks';
import { legal, settings as t, workspace } from './messages.en-US';

export function SettingsDialog({ close }: { close: () => void }) {
  return (
    <Modal title={workspace.settings} dismiss={null} onClose={close}>
      <dl className='about'>
        <div>
          <dt>{t.app}</dt>
          <dd>{version}</dd>
        </div>
        <div>
          <dt>{t.grader}</dt>
          <dd>{graderVersion}</dd>
        </div>
      </dl>
      <div className='about-links'>
        <ExternalLink href={legalUrl('terms')}>
          {legal.terms.title}
        </ExternalLink>
        <ExternalLink href={legalUrl('privacy')}>
          {legal.privacy.title}
        </ExternalLink>
        <ExternalLink href='https://github.com/generaltranslation/gt.page'>
          {workspace.viewGithub}
        </ExternalLink>
      </div>
    </Modal>
  );
}

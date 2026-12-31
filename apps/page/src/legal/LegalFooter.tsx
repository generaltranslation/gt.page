import { formatMessage } from '../editor/locale';
import { GitHubMark } from '../workspace/BrandMarks';
import { legal } from '../workspace/messages.en-US';
import { footer } from './messages.en-US';

const repository = 'https://github.com/generaltranslation/gt.page';
export const guides = repository + '/blob/main/apps/docs/content/page/';
const year = String(new Date().getUTCFullYear());

export function LegalFooter() {
  return (
    <footer className='legal-footer'>
      <div className='tc-rail'>
        <div className='legal-footer-grid'>
          <div>
            <a
              className='legal-footer-logo'
              href='/'
              aria-label={footer.home}
            />
            <p>{footer.tagline}</p>
          </div>
          <nav aria-label={footer.product}>
            <h2>{footer.product}</h2>
            <a href='/'>{footer.editor}</a>
            <a href='/downloads'>{footer.downloads}</a>
          </nav>
          <nav aria-label={footer.guides}>
            <h2>{footer.guides}</h2>
            <a href={guides + 'index.md'}>{footer.quickstart}</a>
            <a href={guides + 'documents.md'}>{footer.drafts}</a>
            <a href={guides + 'google-docs.md'}>{footer.google}</a>
            <a href={guides + 'writing.md'}>{footer.writing}</a>
          </nav>
          <nav aria-label={footer.resources}>
            <h2>{footer.resources}</h2>
            <a href={repository}>
              <GitHubMark />
              {footer.github}
            </a>
            <a href={repository + '/issues/new'}>{footer.issues}</a>
            <a href={repository + '/blob/main/LICENSE.md'}>{footer.license}</a>
          </nav>
          <nav aria-label={footer.company}>
            <h2>{footer.company}</h2>
            <a href='https://generaltranslation.com/careers'>
              {footer.careers}
            </a>
            <a href='https://generaltranslation.com/contact'>
              {footer.contact}
            </a>
          </nav>
          <nav aria-label={legal.label}>
            <h2>{legal.label}</h2>
            <a href='/legal/terms'>{legal.terms.title}</a>
            <a href='/legal/privacy'>{legal.privacy.title}</a>
            <a href='/legal'>{legal.resources}</a>
          </nav>
        </div>
        <div className='legal-footer-bar'>
          {formatMessage(footer.copyright, { year })}
        </div>
      </div>
    </footer>
  );
}

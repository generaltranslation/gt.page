import {
  ChatGPTMark,
  GitHubMark,
  GoogleDocsMark,
  PangramMark,
} from '../workspace/BrandMarks';
import { downloads, legal } from '../workspace/messages.en-US';
import { LegalLayout } from './LegalPage';
import { connections, terms } from './messages.en-US';
import { policies } from './policies';

const services = [
  [connections.google, GoogleDocsMark],
  [connections.github, GitHubMark],
  [connections.pangram, PangramMark],
  [connections.chatgpt, ChatGPTMark],
] as const;

// OAuth providers and users can read this page without starting the editor.
export function ConnectionsPage() {
  return (
    <LegalLayout>
      <article className='legal-document-shell account-connections'>
        <header className='legal-document-aside'>
          <a className='tc-back-link' href='/'>
            {downloads.open}
          </a>
          <h1>{legal.connections}</h1>
          <p>{connections.intro}</p>
          <nav>
            {Object.values(policies).map(({ title, href }) => (
              <a key={href} href={href}>
                {title}
              </a>
            ))}
            <a href={'mailto:' + terms.email}>{connections.contact}</a>
          </nav>
        </header>
        <div className='legal-document-body'>
          {services.map(([service, Mark]) => (
            <section key={service.name}>
              <h2>
                <Mark />
                {service.name}
              </h2>
              <p>{service.text}</p>
            </section>
          ))}
          <div className='legal-summary'>
            <p>{connections.checks}</p>
            <p>{connections.disconnect}</p>
          </div>
        </div>
      </article>
    </LegalLayout>
  );
}

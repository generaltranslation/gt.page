import { formatMessage, UserError } from '../editor/locale.ts';
import { integrationErrors } from './errors.ts';
import { githubFile, readGitHubFile } from './github.ts';
import { createGitHubPages } from './githubTree.ts';
import type { DocumentLink, DocumentSource } from './integrations.ts';
import { integrationMessages } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';

// Opens public files as local drafts. There is no GitHub account or write
// access, so every request is anonymous.
export function createGitHubIntegration() {
  const pages = createGitHubPages();

  function current(draft: PageDocument) {
    const file =
      typeof draft.githubUrl === 'string'
        ? githubFile(draft.githubUrl)
        : undefined;
    if (file) return { ...file, provider: 'github' as const };
  }
  return {
    id: 'github',
    capabilities: { save: 'local', comments: false },
    connected: false,
    current,
    resolve(input: string): DocumentLink | undefined {
      const file = githubFile(input);
      if (!file) return;
      return {
        url: file.url,
        loading: formatMessage(integrationMessages.openingGitHub, {
          name: file.name,
        }),
        async open({ drafts, signal }) {
          signal.throwIfAborted();
          const saved = drafts.find((doc) => doc.githubUrl === file.url);
          if (saved) return { kind: 'resume', id: saved.id };
          return { kind: 'draft', doc: await readGitHubFile(file, signal) };
        },
      };
    },
    follow(draft: PageDocument, href: string): DocumentLink | undefined {
      const source = current(draft);
      if (!source) return;
      return {
        url: source.url,
        loading: formatMessage(integrationMessages.openingPage, { href }),
        async open({ drafts, signal }) {
          const file = await pages.find(source, href, signal);
          if (!file) throw new UserError(integrationErrors.page);
          const saved = drafts.find((doc) => doc.githubUrl === file.url);
          if (saved) return { kind: 'resume', id: saved.id };
          return { kind: 'draft', doc: await readGitHubFile(file, signal) };
        },
      };
    },
  } as const satisfies DocumentSource;
}

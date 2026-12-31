import { formatMessage, UserError } from '../editor/locale.ts';
import { githubErrors, integrationErrors } from './errors.ts';
import { GitHubAccessError, githubFile, readGitHubFile } from './github.ts';
import { isDesktop } from './platform.ts';
import { createGitHubPages } from './githubTree.ts';
import type { DocumentLink, DocumentSource } from './integrations.ts';
import { integrationMessages } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';
import { belongsTo, type GitHubWorkspace } from './githubWorkspace.ts';

export function createGitHubIntegration() {
  const pages = createGitHubPages();
  let login: string | undefined;
  let project: GitHubWorkspace | undefined;
  let paths: readonly string[] | undefined;

  async function read(url: string, signal: AbortSignal) {
    if (!isDesktop || !login) throw new UserError(githubErrors.missing);
    const account = login;
    const { accountDraft, readGitHubTarget } =
      await import('./githubAccount.ts');
    const draft = await accountDraft(
      await readGitHubTarget(url, signal),
      signal
    );
    if (login !== account) throw new UserError(githubErrors.missing);
    return draft;
  }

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
    get connected() {
      return !!login;
    },
    setLogin(value?: string) {
      if (isDesktop) login = value;
    },
    setProject(
      next: GitHubWorkspace | undefined,
      files: readonly string[] | undefined
    ) {
      project = next?.project ? next : undefined;
      paths = files;
    },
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
          const saved = drafts.find(
            (doc) => !doc.githubTarget && doc.githubUrl === file.url
          );
          if (saved) return { kind: 'resume', id: saved.id };
          // Public imports never need an account, even when signed in.
          try {
            return { kind: 'draft', doc: await readGitHubFile(file, signal) };
          } catch (error) {
            if (!login || !(error instanceof GitHubAccessError)) throw error;
            return { kind: 'draft', doc: await read(file.url, signal) };
          }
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
          const privateSource = draft.githubAccess === 'private';
          if (privateSource && (!isDesktop || !login))
            throw new UserError(githubErrors.missing);
          if (
            privateSource &&
            project &&
            project.login === login &&
            belongsTo(draft, project)
          ) {
            const workspace = project;
            const { followProjectLink } = await import('./githubProject.ts');
            if (project !== workspace)
              throw new UserError(githubErrors.missing);
            return followProjectLink(
              workspace,
              paths,
              draft,
              href,
              drafts,
              signal
            );
          }
          const file = privateSource
            ? await (
                await import('./githubAccount.ts')
              ).linkedGitHubFile(source.url, href, signal)
            : await pages.find(source, href, signal);
          if (!file) throw new UserError(integrationErrors.page);
          const saved = drafts.find(
            (doc) => !doc.githubTarget && doc.githubUrl === file.url
          );
          if (saved) return { kind: 'resume', id: saved.id };
          return {
            kind: 'draft',
            doc: privateSource
              ? await read(file.url, signal)
              : await readGitHubFile(file, signal),
          };
        },
      };
    },
  } as const satisfies DocumentSource & {
    setLogin(value?: string): void;
    setProject(
      next: GitHubWorkspace | undefined,
      files: readonly string[] | undefined
    ): void;
  };
}

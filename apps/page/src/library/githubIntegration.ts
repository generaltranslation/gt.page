import { formatMessage, UserError } from '../editor/locale.ts';
import {
  GitHubAccessError,
  githubFile,
  readGitHubFile,
  type GitHubFile,
} from './github.ts';
import {
  connectGitHub,
  githubConfigured,
  type GitHubAccess,
} from './githubAuth.ts';
import {
  commitGitHubFile,
  getGitHubTarget,
  githubLogin,
  readAuthenticatedGitHubFile,
  type GitHubTarget,
} from './githubCommit.ts';
import { createGitHubPages } from './githubTree.ts';
import type {
  DocumentIntegration,
  DocumentLink,
  OpenAuthorization,
  OpenResult,
} from './integrations.ts';
import {
  githubCommitErrors,
  githubErrors,
  integrationErrors,
} from './errors.ts';
import { integrationMessages } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';

type SignIn = { signal: AbortSignal; token?: string; access?: GitHubAccess };
type Commit = {
  target: GitHubTarget;
  text: string;
  message: string;
  signal: AbortSignal;
};

export function createGitHubIntegration() {
  let account:
    | { login: string; token: string; access: GitHubAccess | 'token' }
    | undefined;
  const pages = createGitHubPages();

  function loginFor(access: GitHubAccess = 'public') {
    if (access === 'private' && account?.access === 'public') return;
    return account?.login;
  }

  // Run a request with private access, or ask for it and run the request again.
  async function withPrivateAccess(
    request: (token: string, signal: AbortSignal) => Promise<OpenResult>,
    signal: AbortSignal,
    reason: string = githubErrors.missing
  ): Promise<OpenResult> {
    const authorize = (message: string): OpenAuthorization => ({
      kind: 'authorize',
      message,
      proceed: (next) => withPrivateAccess(request, next, reason),
    });
    signal.throwIfAborted();
    const current = account;
    if (!current || current.access === 'public') return authorize(reason);
    try {
      const result = await request(current.token, signal);
      signal.throwIfAborted();
      return account === current ? result : authorize(reason);
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof GitHubAccessError)) throw error;
      if (error.status === 401) {
        if (account === current) account = undefined;
        return authorize(githubCommitErrors.auth);
      }
      return authorize(
        formatMessage(githubErrors.inaccessible, { login: current.login })
      );
    }
  }

  async function openPrivate(
    file: GitHubFile,
    token: string,
    signal: AbortSignal
  ): Promise<OpenResult> {
    const doc = await readAuthenticatedGitHubFile(file, token, signal);
    return { kind: 'draft', doc: { ...doc, githubAccess: 'private' } };
  }

  // The linking page shows whether its repository is private, so a missing
  // page never turns into a request to sign in.
  async function openLinkedPage(
    source: GitHubFile,
    href: string,
    drafts: readonly PageDocument[],
    signal: AbortSignal,
    token?: string
  ): Promise<OpenResult> {
    const file = await pages.find(source, href, token, signal);
    if (!file) throw new UserError(integrationErrors.page);
    const saved = drafts.find((doc) => doc.githubUrl === file.url);
    if (saved) return { kind: 'resume', id: saved.id };
    return token
      ? openPrivate(file, token, signal)
      : { kind: 'draft', doc: await readGitHubFile(file, signal) };
  }

  function token() {
    if (!account) throw new UserError(githubCommitErrors.auth);
    return account.token;
  }
  const github = {
    id: 'github',
    capabilities: { save: 'commit', comments: false },
    configured: githubConfigured,
    get connected() {
      return !!account;
    },
    get login() {
      return account?.login;
    },
    loginFor,
    async connect({ signal, token, access = 'public' }: SignIn) {
      const value = token ?? (await connectGitHub(signal, access));
      const login = await githubLogin(value, signal);
      signal.throwIfAborted();
      account = {
        login,
        token: value,
        access: token === undefined ? access : 'token',
      };
      return true;
    },
    disconnect() {
      account = undefined;
      pages.clear();
    },
    current(draft: PageDocument) {
      const file =
        typeof draft.githubUrl === 'string'
          ? githubFile(draft.githubUrl)
          : undefined;
      if (file) return { ...file, provider: 'github' as const };
    },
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
          try {
            return { kind: 'draft', doc: await readGitHubFile(file, signal) };
          } catch (error) {
            // GitHub hides private files behind a 404. Network and format
            // failures should never become requests for more permissions.
            if (!(error instanceof GitHubAccessError)) throw error;
            return withPrivateAccess(
              (token, next) => openPrivate(file, token, next),
              signal
            );
          }
        },
      };
    },
    follow(draft: PageDocument, href: string): DocumentLink | undefined {
      const source = github.current(draft);
      if (!source) return;
      return {
        url: source.url,
        loading: formatMessage(integrationMessages.openingPage, { href }),
        open: async ({ drafts, signal }) =>
          draft.githubAccess === 'private'
            ? withPrivateAccess(
                (token, next) =>
                  openLinkedPage(source, href, drafts, next, token),
                signal,
                githubCommitErrors.auth
              )
            : openLinkedPage(source, href, drafts, signal),
      };
    },
    async target(url: string, signal: AbortSignal) {
      return getGitHubTarget(url, token(), signal);
    },
    async save({ target, text, message, signal }: Commit) {
      return commitGitHubFile(target, text, message, token(), signal);
    },
  } as const;
  return github satisfies DocumentIntegration<SignIn, Commit, string>;
}

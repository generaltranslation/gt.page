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
import type {
  DocumentIntegration,
  DocumentLink,
  OpenAuthorization,
  OpenResult,
} from './integrations.ts';
import { githubCommitErrors, githubErrors } from './errors.ts';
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

  function loginFor(access: GitHubAccess = 'public') {
    if (access === 'private' && account?.access === 'public') return;
    return account?.login;
  }

  function authorize(file: GitHubFile, message: string): OpenAuthorization {
    return {
      kind: 'authorize',
      message,
      proceed: (signal) => openAuthenticated(file, signal),
    };
  }

  async function openAuthenticated(
    file: GitHubFile,
    signal: AbortSignal
  ): Promise<OpenResult> {
    signal.throwIfAborted();
    const current = account;
    if (!current || current.access === 'public')
      return authorize(file, githubErrors.missing);
    try {
      const doc = await readAuthenticatedGitHubFile(
        file,
        current.token,
        signal
      );
      signal.throwIfAborted();
      if (account !== current) return authorize(file, githubErrors.missing);
      return { kind: 'draft', doc: { ...doc, githubAccess: 'private' } };
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof GitHubAccessError)) throw error;
      if (error.status === 401) {
        if (account === current) account = undefined;
        return authorize(file, githubCommitErrors.auth);
      }
      return authorize(
        file,
        formatMessage(githubErrors.inaccessible, { login: current.login })
      );
    }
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
            return openAuthenticated(file, signal);
          }
        },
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

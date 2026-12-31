import { createGitHubIntegration } from './githubIntegration.ts';
import { createGoogleIntegration } from './googleIntegration.ts';
import { markdownIntegration } from './markdownIntegration.ts';
import { sourceUrl } from './sourceUrl.ts';
import type { PageDocument } from './storage.ts';

// Opening a link must never start a popup without a user gesture. A provider
// can return a prompt, then resume in the click handler with the same signal.
export type OpenPrompt = {
  kind: 'prompt';
  title: string;
  message: string;
  // Why the last attempt failed, shown beside the unchanged instructions.
  error?: string;
  label: string;
  // Replaces the label while an attempt runs.
  pending: string;
  // The provider draws its own dialog in this page. A modal dialog would cover
  // it, so ours closes for the attempt and returns if there is more to do.
  covered?: boolean;
  view: string;
  prepare?: () => void;
  proceed: (signal: AbortSignal) => Promise<OpenResult>;
};

// The workspace can also use a provider's existing sign-in dialog. This
// resumes the same request after the provider has verified the account.
export type OpenAuthorization = {
  kind: 'authorize';
  message: string;
  proceed: (signal: AbortSignal) => Promise<OpenResult>;
};

export type OpenResult =
  | { kind: 'resume'; id: string }
  | { kind: 'draft'; doc: PageDocument }
  | { kind: 'live' }
  | OpenAuthorization
  | OpenPrompt;

export type DocumentLink = {
  url: string;
  loading: string;
  // A page might have no Markdown version. Preserve ordinary link pastes.
  discover?: boolean;
  open: (context: {
    drafts: readonly PageDocument[];
    signal: AbortSignal;
  }) => Promise<OpenResult>;
};

export interface DocumentSource {
  readonly id: string;
  readonly capabilities: {
    save: 'local' | 'commit' | 'autosave';
    comments: boolean;
  };
  readonly connected: boolean;
  resolve(input: string): DocumentLink | undefined;
  current(draft: PageDocument): { provider: string; url: string } | undefined;
  // Open a relative link from a draft that came from this source.
  follow?(draft: PageDocument, href: string): DocumentLink | undefined;
}

// Local imports only implement DocumentSource. Connected providers own
// their respective writes, e.g. reviewed commits and live session flushes.
export interface DocumentIntegration<
  Auth,
  Change,
  Receipt,
> extends DocumentSource {
  connect(options: Auth): Promise<boolean>;
  disconnect(): void | Promise<void>;
  save(change: Change): Promise<Receipt>;
}

// Connections live in one workspace, never in a server or module singleton.
export function createIntegrations() {
  const github = createGitHubIntegration();
  const googleDocs = createGoogleIntegration();
  // A live document takes precedence over the last selected local draft.
  const providers = [googleDocs, github, markdownIntegration] as const;
  return {
    github,
    googleDocs,
    providers,
    resolve(input: string, origin?: string) {
      input = input.trim();
      if (/\s/.test(input)) return;
      // A copied editor address should open the same source as a direct visit.
      const address = URL.parse(input);
      if (
        address &&
        !address.username &&
        !address.password &&
        (address.origin === 'https://gt.page' || address.origin === origin)
      ) {
        input = sourceUrl(address.pathname, address.search) ?? input;
      }
      input = input.replace(/^https:\/(?=[^/])/i, 'https://');
      for (const provider of providers) {
        const link = provider.resolve(input);
        if (link) return { ...link, provider: provider.id };
      }
    },
    current(draft: PageDocument) {
      for (const provider of providers) {
        const source = provider.current(draft);
        if (source) return source;
      }
    },
    follow(draft: PageDocument, href: string) {
      for (const provider of [github, markdownIntegration]) {
        const link = provider.follow(draft, href);
        if (link) return { ...link, provider: provider.id };
      }
    },
  };
}

export type Integrations = ReturnType<typeof createIntegrations>;
export type IntegrationId = Integrations['providers'][number]['id'];

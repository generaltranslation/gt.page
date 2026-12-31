import { GoogleClient, GoogleError } from './googleClient.ts';
import { GoogleSession } from './googleSession.ts';
import { googleFile, googleUrl, type GoogleFile } from './googleUrl.ts';
import type {
  DocumentIntegration,
  DocumentLink,
  OpenPrompt,
  OpenResult,
} from './integrations.ts';
import { integrationErrors } from './errors.ts';
import { integrationMessages as messages } from './messages.en-US.ts';

export function createGoogleIntegration(client = new GoogleClient()) {
  const session = new GoogleSession(client);

  function prepare() {
    if (client.configured)
      void client.prepare().catch(() => {
        // A click retries loading the SDK and reports any failure.
      });
  }
  function choose(file: GoogleFile, error?: string): OpenPrompt {
    return {
      kind: 'prompt',
      title: messages.allowGoogle,
      message: messages.chooseHelp,
      error,
      label: messages.chooseGoogle,
      pending: messages.connectingGoogle,
      covered: true,
      view: messages.viewGoogle,
      proceed: (signal) => openLink(file, signal, true),
    };
  }
  function connectPrompt(file: GoogleFile, pick: boolean): OpenPrompt {
    return {
      kind: 'prompt',
      title: messages.openGoogle,
      message: messages.connectHelp,
      label: messages.connectGoogle,
      pending: messages.connectingGoogle,
      covered: pick,
      view: messages.viewGoogle,
      prepare,
      async proceed(signal) {
        await client.connect(signal);
        return openLink(file, signal, pick);
      },
    };
  }
  async function openLink(
    file: GoogleFile,
    signal: AbortSignal,
    pick = false
  ): Promise<OpenResult> {
    signal.throwIfAborted();
    if (!client.configured) throw new GoogleError('setup');
    if (!client.connected) return connectPrompt(file, pick);
    // A URL identifies the document but doesn't grant drive.file access.
    // Only a selection matching the original link can complete this request.
    if (pick) {
      const id = await client.pick(signal, file.id);
      signal.throwIfAborted();
      if (id !== file.id)
        return choose(file, id ? integrationErrors.wrongGoogle : undefined);
    }
    try {
      if (!(await session.open(file.id, file.tab, signal)))
        throw new GoogleError('conflict');
      return { kind: 'live' };
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof GoogleError)) throw error;
      if (error.code === 'expired') return connectPrompt(file, pick);
      if (error.code === 'denied' || error.code === 'missing')
        return choose(file, pick ? error.message : undefined);
      throw error;
    }
  }

  const googleDocs = {
    id: 'google-docs',
    capabilities: { save: 'autosave', comments: true },
    client,
    session,
    prepare,
    get connected() {
      return client.connected;
    },
    connect: (signal?: AbortSignal) => client.connect(signal),
    disconnect: () => client.disconnect(),
    save: () => session.flush(),
    async pick() {
      const id = await client.pick();
      return !!id && session.open(id);
    },
    current() {
      const { file } = session.snapshot();
      if (file)
        return {
          url: googleUrl(file.doc.id, file.tab.id),
          provider: 'google-docs' as const,
        };
    },
    resolve(input: string): DocumentLink | undefined {
      const file = googleFile(input);
      if (!file) return;
      return {
        url: file.url,
        loading: messages.openingGoogle,
        open: ({ signal }) => openLink(file, signal),
      };
    },
  } as const;
  return googleDocs satisfies DocumentIntegration<
    AbortSignal | undefined,
    void,
    boolean
  >;
}

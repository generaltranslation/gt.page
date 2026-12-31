import { formatMessage, UserError } from '../editor/locale.ts';
import { readMarkdownFile } from './documents.ts';
import { integrationErrors } from './errors.ts';
import type { DocumentLink, DocumentSource } from './integrations.ts';
import { markdownAddress } from './markdownAddress.ts';
import {
  markdownMediaType,
  MarkdownSizeError,
  readMarkdownSource,
} from './markdownSource.ts';
import { integrationMessages } from './messages.en-US.ts';
import type { PageDocument } from './storage.ts';

type Address = NonNullable<ReturnType<typeof markdownAddress>>;

function candidates(address: Address): Address[] {
  if (address.direct) return [address];
  const base = address.url.endsWith('/') ? address.url + 'index' : address.url;
  return [
    ...['.md', '.mdx', '.markdown'].map((extension) => ({
      url: base + extension,
      name: address.name + extension,
      direct: true,
    })),
    // Some sites serve Markdown from the page URL via the Accept header.
    address,
  ];
}

async function download(file: Address, signal: AbortSignal) {
  const options = {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal,
  } as const;
  let response: Response;
  try {
    response = await fetch(file.url, {
      ...options,
      headers: { Accept: 'text/markdown, text/mdx, text/plain;q=0.9' },
      referrerPolicy: 'no-referrer',
    });
  } catch (error) {
    signal.throwIfAborted();
    // A public file may be readable without allowing cross-origin JavaScript.
    // The server only accepts public HTTPS Markdown paths, never page URLs.
    if (!(error instanceof TypeError) || !file.direct || new URL(file.url).port)
      throw error;
    response = await fetch('/markdown', {
      ...options,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: file.url }),
      referrerPolicy: 'origin',
    });
  }
  let name = file.name;
  if (!file.direct) {
    const type = markdownMediaType(response);
    if (!type || type === 'plain') {
      void response.body?.cancel().catch(() => {});
      throw new UserError(integrationErrors.markdown);
    }
    name += '.' + type;
  }
  const text = await readMarkdownSource(response, signal);
  signal.throwIfAborted();
  const doc = await readMarkdownFile(name, text).catch(() => {
    throw new UserError(integrationErrors.invalid);
  });
  signal.throwIfAborted();
  return { ...doc, markdownUrl: file.url };
}

function resolve(input: string): DocumentLink | undefined {
  const address = markdownAddress(input);
  if (!address) return;
  return {
    url: address.url,
    discover: !address.direct,
    loading: formatMessage(integrationMessages.openingMarkdown, {
      host: new URL(address.url).host,
    }),
    async open({ drafts, signal }) {
      signal.throwIfAborted();
      const files = candidates(address);
      for (const file of files) {
        const saved = drafts.find((doc) => doc.markdownUrl === file.url);
        if (saved) return { kind: 'resume', id: saved.id };
      }
      const timeout = AbortSignal.timeout(address.direct ? 20_000 : 8_000);
      const request = AbortSignal.any([signal, timeout]);
      for (const file of files) {
        try {
          return { kind: 'draft', doc: await download(file, request) };
        } catch (error) {
          signal.throwIfAborted();
          if (timeout.aborted) throw new UserError(integrationErrors.timeout);
          if (error instanceof MarkdownSizeError) throw error;
          if (address.direct && error instanceof UserError) throw error;
        }
      }
      throw new UserError(integrationErrors.markdown);
    },
  };
}

export const markdownIntegration = {
  id: 'markdown',
  capabilities: { save: 'local', comments: false },
  connected: false,
  current(draft: PageDocument) {
    if (typeof draft.markdownUrl !== 'string') return;
    const address = markdownAddress(draft.markdownUrl);
    if (address) return { provider: 'markdown' as const, url: address.url };
  },
  resolve,
  // The site serves the page's own address, so a relative URL is enough.
  follow(draft: PageDocument, href: string) {
    const url = URL.parse(href, markdownIntegration.current(draft)?.url);
    return url ? resolve(url.href) : undefined;
  },
} as const satisfies DocumentSource;

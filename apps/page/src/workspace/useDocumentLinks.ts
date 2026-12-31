import { workspaceErrors } from './errors';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useState } from 'react';
import type {
  DocumentLink,
  Integrations,
  IntegrationId,
  OpenAuthorization,
  OpenPrompt,
  OpenResult,
} from '../library/integrations';
import { userMessage } from '../editor/locale';
import { integrationErrors } from '../library/errors';
import { sourceUrl } from '../library/sourceUrl';
import type { PageDocument } from '../library/storage';

export type LinkPrompt = Omit<OpenPrompt, 'kind' | 'proceed'> & {
  url: string;
  busy?: boolean;
  proceed: () => void;
};
type Request = {
  link?: ReturnType<Integrations['resolve']>;
  from?: PageDocument;
  fallback?: () => void;
  hash?: string;
};
type Step =
  | ({ kind: 'prompt' } & LinkPrompt)
  | {
      kind: 'authorize';
      provider: IntegrationId;
      message: string;
      url: string;
      proceed: () => void;
    };

export function useDocumentLinks(
  integrations: Integrations,
  drafts: readonly PageDocument[],
  doc: PageDocument | undefined,
  blocked: boolean,
  open: (id: string) => void,
  add: (doc: PageDocument) => void,
  openedLive: () => void,
  showHeading: (doc: PageDocument, hash: string) => void
) {
  const navigate = useNavigate();
  // Read the original path before the router decodes filename characters.
  const [request, setRequest] = useState<Request | undefined>(() => {
    const url = sourceUrl(location.pathname, location.search);
    return url ? { link: integrations.resolve(url) } : undefined;
  });
  const [prompt, setPrompt] = useState<Step>();
  const [error, setError] = useState('');
  const active = doc && integrations.current(doc);
  const ready = !!doc;
  // A slow paste must not take the writer away from a newer edit or another draft.
  const interrupted = blocked || !!(request?.from && request.from !== doc);
  const start = useEffectEvent((link: DocumentLink, signal: AbortSignal) =>
    link.open({ drafts, signal })
  );
  const finish = useEffectEvent(
    (result: Exclude<OpenResult, OpenPrompt | OpenAuthorization>) => {
      if (!interrupted) {
        if (result.kind === 'resume') open(result.id);
        else if (result.kind === 'draft') add(result.doc);
        else openedLive();
        const target =
          result.kind === 'resume'
            ? drafts.find((draft) => draft.id === result.id)
            : result.kind === 'draft'
              ? result.doc
              : undefined;
        if (target && request?.hash) showHeading(target, request.hash);
      }
      setRequest(undefined);
    }
  );

  function cancel() {
    setPrompt(undefined);
    setRequest(undefined);
  }
  if (request && ready && (interrupted || !request.link)) {
    if (!interrupted) setError(integrationErrors.unsupported);
    cancel();
  }

  useEffect(() => {
    if (!request?.link || !ready || interrupted) return;
    const controller = new AbortController();
    const { signal } = controller;
    // A failed step stays in its dialog, so it can be retried there.
    async function run(action: () => Promise<OpenResult>, from?: LinkPrompt) {
      try {
        const result = await action();
        if (signal.aborted) return;
        if (result.kind !== 'prompt' && result.kind !== 'authorize') {
          setPrompt(undefined);
          finish(result);
          return;
        }
        if (result.kind === 'authorize') {
          const proceed = () => {
            if (signal.aborted) return;
            setPrompt(undefined);
            void run(() => result.proceed(signal));
          };
          setPrompt({
            ...result,
            provider: link.provider,
            url: link.url,
            proceed,
          });
          return;
        }
        const step: LinkPrompt = {
          ...result,
          url: link.url,
          proceed() {
            if (signal.aborted) return;
            setPrompt(
              result.covered
                ? undefined
                : { ...step, kind: 'prompt', busy: true, error: undefined }
            );
            void run(() => result.proceed(signal), step);
          },
        };
        setPrompt({ ...step, kind: 'prompt' });
      } catch (reason) {
        if (signal.aborted) return;
        if (from) {
          const message = userMessage(reason, workspaceErrors.link);
          setPrompt({ ...from, kind: 'prompt', error: message });
          return;
        }
        setRequest(undefined);
        if (fallback) fallback();
        else setError(userMessage(reason, workspaceErrors.link));
      }
    }
    const { link, fallback } = request;
    void run(() => start(link, signal));
    return () => controller.abort();
  }, [request, ready, interrupted]);

  // Share only the canonical source and tab, never draft text or credentials.
  const path = active ? '/' + active.url : '/';
  useEffect(() => {
    if (!ready || request) return;
    if (path === '/' && location.pathname === '/') return;
    const address = new URL(path, location.origin);
    if (new URLSearchParams(location.search).has('safe'))
      address.searchParams.set('safe', '1');
    const href = address.pathname + address.search;
    if (href !== location.pathname + location.search + location.hash)
      void navigate({ href, replace: true, resetScroll: false }).catch(() =>
        setError(workspaceErrors.address)
      );
  }, [navigate, path, ready, request]);

  function onPasteUrl(text: string, fallback: () => void) {
    if (blocked || !doc) return false;
    const link = integrations.resolve(text, location.origin);
    if (!link) return false;
    setError('');
    setPrompt(undefined);
    setRequest({
      link,
      from: doc,
      fallback: link.discover ? fallback : undefined,
    });
    return true;
  }

  // Open a relative link in its own document, leaving this one as it is.
  function onOpenLink(href: string) {
    if (blocked || !doc) return;
    const link = integrations.follow(doc, href);
    setError(link ? '' : integrationErrors.page);
    setPrompt(undefined);
    if (link)
      setRequest({ link, from: doc, hash: URL.parse(href, link.url)?.hash });
  }

  return {
    active,
    onPasteUrl,
    onOpenLink: active ? onOpenLink : undefined,
    loading: request?.link?.loading,
    starting: !!request && !request.from,
    prompt,
    cancel,
    error,
    dismiss: () => setError(''),
  };
}

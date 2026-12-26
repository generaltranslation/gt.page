import { useNavigate } from '@tanstack/react-router';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import {
  githubFile,
  githubFromPath,
  githubPath,
  readGitHubFile,
  type GitHubFile,
} from '../library/github';
import { githubErrors } from '../library/messages.en-US';
import type { PageDocument } from '../library/storage';

type CurrentDocument = Pick<PageDocument, 'id' | 'githubUrl'>;
type Request = { file?: GitHubFile; from?: CurrentDocument };

export function useGitHub(
  docs: readonly PageDocument[],
  doc: CurrentDocument | undefined,
  blocked: boolean,
  open: (id: string) => void,
  add: (doc: PageDocument) => void
) {
  const navigate = useNavigate();
  // Read the original path before the router decodes filename characters.
  const [request, setRequest] = useState<Request | undefined>(() =>
    /^\/gh(?:\/|$)/.test(location.pathname)
      ? { file: githubFromPath(location.pathname) }
      : undefined
  );
  const [error, setError] = useState('');
  const source = doc?.githubUrl;
  const active = useMemo(
    () => (typeof source === 'string' ? githubFile(source) : undefined),
    [source]
  );
  const existing =
    request?.file && docs.find((d) => d.githubUrl === request.file?.url);
  const ready = !!doc;
  // A slow paste must not take the writer away from a newer edit or another draft.
  const interrupted = blocked || !!(request?.from && request.from !== doc);
  const finish = useEffectEvent((result: PageDocument | string) => {
    if (!interrupted) {
      if (typeof result === 'string') open(result);
      else add(result);
    }
    setRequest(undefined);
  });

  if (request && ready && (interrupted || !request.file)) {
    if (!interrupted) setError(githubErrors.invalidUrl);
    setRequest(undefined);
  }

  useEffect(() => {
    if (!request?.file || !ready || interrupted) return;
    const controller = new AbortController();
    const { signal } = controller;
    const result = existing
      ? Promise.resolve(existing.id)
      : readGitHubFile(request.file, signal);
    void result.then(
      (page) => {
        if (!signal.aborted) finish(page);
      },
      (reason: Error) => {
        if (signal.aborted) return;
        setError(reason.message);
        setRequest(undefined);
      }
    );
    return () => controller.abort();
  }, [request, ready, interrupted, existing]);

  // The address shares the public source, never the text of the local draft.
  const path = active ? githubPath(active) : '/';
  useEffect(() => {
    if (!ready || request) return;
    if (path === '/' && location.pathname === '/') return;
    const href =
      path +
      (new URLSearchParams(location.search).has('safe') ? '?safe=1' : '');
    if (href !== location.pathname + location.search + location.hash)
      void navigate({ href, replace: true, resetScroll: false }).catch(() =>
        setError(githubErrors.invalidUrl)
      );
  }, [navigate, path, ready, request]);

  function onPasteUrl(text: string) {
    const file = githubFile(text);
    if (!file || blocked || !doc) return false;
    setError('');
    setRequest({ file, from: doc });
    return true;
  }

  return {
    active,
    onPasteUrl,
    loading: request?.file?.name,
    starting: !!request && !request.from,
    cancel: () => setRequest(undefined),
    error,
    dismiss: () => setError(''),
  };
}

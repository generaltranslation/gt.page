import { userMessage } from '../editor/locale.ts';
import { revisionErrors } from './errors.ts';
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { canUndo, changeBuild, readBuild, type Revision } from './revisions.ts';
import { useEditorTools } from './useEditorTools.ts';
import { useRules } from './useRules.ts';
import type { Settings } from '../grading/document.ts';

export function useRevisions(
  documentVersion: number,
  blocked: boolean,
  onError: (message: string) => void,
  settings: Settings,
  onSettings: (settings: Settings) => void
) {
  const [safe] = useState(() =>
    new URLSearchParams(location.search).has('safe')
  );
  const [saved, setSaved] = useState(() => {
    try {
      return safe ? undefined : readBuild(localStorage);
    } catch {
      return undefined;
    }
  });
  const [preview, setPreview] = useState<Revision>();
  const rules = useRules(
    safe,
    blocked || !!preview,
    settings,
    onSettings,
    onError
  );
  const [ready, setReady] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const undoAvailable = useMemo(() => {
    try {
      return !!saved && canUndo(sessionStorage, saved);
    } catch {
      return false;
    }
  }, [saved]);
  // Never mount a build for a different schema on a live document.
  const custom = saved?.documentVersion === documentVersion ? saved : undefined;

  function show(value?: Revision) {
    setReady(false);
    setPreviewError('');
    setPreview(value);
  }
  function commit(value: Revision | 'undo' | 'reset') {
    const change =
      typeof value === 'string'
        ? value
        : { save: { ...value, documentVersion } };
    setSaved(changeBuild(localStorage, sessionStorage, saved, change));
    show();
  }
  function keep(value: Revision | 'undo' | 'reset') {
    try {
      commit(value);
    } catch (error) {
      onError(userMessage(error, revisionErrors.save));
    }
  }
  // Complete the React commit before returning a tool result so immediately
  // following requests (including the other transport) see the new revision.
  const call = useEditorTools(
    {
      saved,
      preview,
      ready,
      failed: !!previewError,
      undoAvailable,
      blocked: safe,
      paused: blocked || !!rules.preview,
      ruleCall: rules.call,
      rulePreview: rules.preview?.id,
      show: (next) => flushSync(() => show(next)),
      save: (next) => flushSync(() => commit(next)),
    },
    safe
  );
  return {
    saved,
    rules,
    safe,
    custom,
    preview,
    ready,
    previewError,
    undoAvailable,
    keep,
    discard: () => show(),
    setReady,
    setPreviewError,
    call,
  };
}

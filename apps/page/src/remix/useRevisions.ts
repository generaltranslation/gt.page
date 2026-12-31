import { userMessage } from '../editor/locale.ts';
import { revisionErrors } from './errors.ts';
import { useMemo, useState } from 'react';
import { canUndo, changeBuild, readBuild } from './revisions.ts';

export function useRevisions(
  documentVersion: number,
  onError: (message: string) => void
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
  const undoAvailable = useMemo(() => {
    try {
      return !!saved && canUndo(sessionStorage, saved);
    } catch {
      return false;
    }
  }, [saved]);
  // Never mount a build for a different schema on a live document.
  const custom = saved?.documentVersion === documentVersion ? saved : undefined;

  function restore(change: 'undo' | 'reset') {
    try {
      setSaved(changeBuild(localStorage, sessionStorage, saved, change));
    } catch (error) {
      onError(userMessage(error, revisionErrors.save));
    }
  }
  return { saved, safe, custom, undoAvailable, restore };
}

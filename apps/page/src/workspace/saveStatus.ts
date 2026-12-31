import { useLayoutEffect } from 'react';
import type { workspace } from './messages.en-US';

export type SaveStatus = keyof typeof workspace.status;

export function useUnloadGuard(unsaved: boolean) {
  useLayoutEffect(() => {
    if (!unsaved) return;
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [unsaved]);
}

// Skip fast writes. Once Saving is visible, wait for a quiet spell before
// showing Saved so that another edit won't immediately reverse the change.
export function scheduleSaveStatus(
  visible: SaveStatus,
  status: SaveStatus,
  show: (status: SaveStatus) => void
) {
  if (visible === status) return;
  if (status === 'unsaved' || (visible === 'unsaved' && status === 'saved')) {
    show(status);
    return;
  }
  const timer = setTimeout(() => show(status), status === 'saving' ? 250 : 400);
  return () => clearTimeout(timer);
}

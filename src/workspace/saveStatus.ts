import type { workspace } from './messages.en-US';

export type SaveStatus = keyof typeof workspace.status;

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

import { createContext, use, useSyncExternalStore } from 'react';
import {
  browserDownload,
  detectBrowser,
  type Download,
} from '../library/downloads';

// The build the server chose from the request, reused during hydration.
export const RequestedDownload = createContext<Download | undefined>(undefined);

// The Library mounts again when the workspace opens. Keep the result outside
// React so the new link starts with the right build.
let detected: { target: Download | undefined } | undefined;
let detection: Promise<void> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  detection ??= browserDownload(navigator).then((target) => {
    detected = { target };
    for (const notify of listeners) notify();
  });
  return () => {
    listeners.delete(listener);
  };
}

function current() {
  return detected ? detected.target : detectBrowser(navigator);
}

export function useDownload() {
  const requested = use(RequestedDownload);
  return useSyncExternalStore(subscribe, current, () => requested);
}

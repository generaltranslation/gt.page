// Shared by the sandboxed editor host and the desktop main process. No file
// paths, feed URLs or Electron objects cross the preload boundary.
export type UpdateState = { current: string } & (
  | { phase: 'idle' | 'checking' | 'current' }
  | { phase: 'error'; action: 'check' | 'download' | 'install' }
  | { phase: 'available' | 'ready' | 'installing'; version: string }
  | { phase: 'downloading'; version: string; percent: number }
);

declare global {
  interface Window {
    gtPageUpdates?: {
      listen(callback: (state: UpdateState) => void): () => void;
      onOpen(callback: () => void): () => void;
      check(): void;
      download(): void;
      install(): void;
    };
  }
}

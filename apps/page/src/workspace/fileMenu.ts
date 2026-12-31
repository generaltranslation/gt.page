import { useEffect, useEffectEvent } from 'react';
import { isDesktop } from '../library/platform.ts';

export type FileCommand =
  | { type: 'new' }
  | { type: 'import'; name: string; text: string };

declare global {
  interface Window {
    gtPageMenu?: {
      listen(callback: (command: FileCommand) => void): () => void;
    };
  }
}

export function useFileMenu(run: (command: FileCommand) => void) {
  const receive = useEffectEvent(run);
  useEffect(() => {
    if (isDesktop)
      return window.gtPageMenu?.listen((command) => receive(command));
  }, []);
}

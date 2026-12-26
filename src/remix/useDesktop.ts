import { useCallback, useEffect, useRef, useState } from 'react';
import {
  desktopLink,
  localDesktop,
  type Pairing,
  type Launch,
} from './desktop.ts';
import type { ToolCall } from './toolDefinitions.ts';

type Status = 'connecting' | 'waiting' | 'connected' | 'failed' | 'opened';
type Connection = { status: Status; launch: Launch };
export type DesktopLink = ReturnType<typeof useDesktop>;

export function useDesktop(call: ToolCall) {
  const [connection, setConnection] = useState<Connection>();
  const active = useRef<AbortController>(undefined);
  const disconnect = useCallback(() => {
    active.current?.abort();
    active.current = undefined;
    setConnection(undefined);
  }, []);
  useEffect(() => {
    window.addEventListener('pagehide', disconnect);
    return () => {
      window.removeEventListener('pagehide', disconnect);
      active.current?.abort();
    };
  }, [disconnect]);

  function connect(template: string) {
    disconnect();
    const pair: Pairing | undefined = localDesktop(location)
      ? { desktop: 'chatgpt', channel: crypto.randomUUID() }
      : undefined;
    const launch = desktopLink(location.origin, template, pair?.channel);
    const controller = new AbortController();
    active.current = controller;
    const update = (status: Status) => {
      if (!controller.signal.aborted) setConnection({ status, launch });
    };
    if (!pair) {
      update('opened');
      location.assign(launch.href);
      return;
    }
    update('connecting');
    void import('./relay.ts')
      .then(async ({ relay }) => {
        if (controller.signal.aborted) return;
        await relay(
          controller.signal,
          call,
          (status) => {
            if (status === 'waiting') location.assign(launch.href);
            update(status);
          },
          pair
        );
      })
      .catch(() => update('failed'));
  }
  return { connection, connect, disconnect };
}

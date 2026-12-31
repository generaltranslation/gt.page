import { useCallback, useState } from 'react';

type Status = { connected: boolean; pending: boolean };

export type ConnectionSetup = {
  // Whether the setup window is showing.
  open: boolean;
  on: boolean;
  choose: (on: boolean) => void;
  leave: () => void;
};

export function useConnectionSetup(enable: () => void) {
  const [setup, setSetup] = useState<'pending' | { on: boolean }>();
  // A reload can resume a pending sign-in. Restoring an already connected
  // account at startup must never prompt the writer to enable it again.
  const track = useCallback(
    ({ pending, connected }: Status, login: boolean) => {
      setSetup((last) => {
        if (pending) return 'pending';
        if (!connected) return undefined;
        if (login || last === 'pending') return { on: true };
        return last;
      });
    },
    []
  );
  const drop = () => setSetup(undefined);
  const choice = setup === 'pending' ? undefined : setup;
  const controls: ConnectionSetup = {
    open: !!choice,
    on: choice?.on ?? true,
    choose: (on) => setSetup({ on }),
    leave() {
      drop();
      if (choice?.on) enable();
    },
  };
  return { controls, track, drop };
}

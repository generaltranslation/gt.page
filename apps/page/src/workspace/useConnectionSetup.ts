import { useCallback, useEffect, useEffectEvent, useState } from 'react';

type Setup = { on: boolean; open: boolean };
const initial: Setup = { on: true, open: true };

export type ConnectionSetup = {
  // Whether the setup window is showing.
  open: boolean;
  on: boolean;
  choose: (on: boolean) => void;
  leave: () => void;
};

// Connecting an account opens a window with its automatic feature switched on.
// Leaving the window keeps that choice, even before the browser sign-in ends.
// Nothing is enabled while the window is still open.
export function useConnectionSetup(
  { connected, waiting }: { connected: boolean; waiting: boolean },
  enable: () => void
) {
  const [setup, setSetup] = useState<Setup>();
  const [requests, setRequests] = useState(0);
  // Trying a failed sign-in again must not turn a declined feature back on.
  const start = useCallback(
    () => setSetup((last) => (last?.open ? last : initial)),
    []
  );
  // A reload during sign-in shows the window again instead of losing it.
  const resume = useCallback(() => setSetup((last) => last ?? initial), []);
  const drop = useCallback(() => setSetup(undefined), []);
  if (setup && !setup.open && !waiting) {
    setSetup(undefined);
    if (connected && setup.on) setRequests(requests + 1);
  }
  const request = useEffectEvent(enable);
  useEffect(() => {
    if (requests) request();
  }, [requests]);
  const controls: ConnectionSetup = {
    open: !!setup?.open,
    on: setup?.on ?? true,
    choose: (on) => setSetup((last) => last && { ...last, on }),
    leave: () => setSetup((last) => last && { ...last, open: false }),
  };
  return { controls, start, resume, drop };
}

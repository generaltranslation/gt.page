import { connectionErrors } from './errors';
import { useEffect, useState } from 'react';
import { attachDesktop, readPairing } from '../remix/desktop';
import { modelContext, registerTools } from '../remix/webmcp';
import type { ToolCall } from '../remix/toolDefinitions';
import { chatgpt as t } from './messages.en-US';
import { PairedPage } from './PairedPage';

export function DesktopPage() {
  const [call, setCall] = useState<ToolCall>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let unregister: (() => void) | undefined;
    function stop() {
      controller.abort();
      unregister?.();
    }
    // Wait for the page to mount before consuming the single-use invitation.
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      const pair = readPairing(new URL(location.href));
      if (!pair || window.top !== window.self) return setFailed(true);
      void attachDesktop(pair, controller.signal)
        .then((invoke) => {
          if (controller.signal.aborted) return;
          setCall(() => invoke);
          const context = modelContext(document, navigator);
          if (context)
            unregister = registerTools(context, invoke, () => {
              /* Visible controls remain available. */
            });
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    });
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, []);
  if (call) return <PairedPage call={call} />;
  return (
    <div className='startup-error'>
      <output>{failed ? connectionErrors.linkExpired : t.opening}</output>
    </div>
  );
}

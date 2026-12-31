import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Loading, Modal } from '../editor/Surfaces';
import { workspace } from './messages.en-US';

type Retry = {
  loading: boolean;
  retry: () => void;
};

// React.lazy caches a rejected import. Start a fresh request on each retry
// and ignore a previous request if its dialog has since been dismissed.
export function loadView<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  fallback: (props: Props, failure?: Retry) => ReactNode
) {
  // Reopening a loaded dialog should restore keyboard focus immediately.
  let loaded: ComponentType<Props> | undefined;
  return function DeferredView(props: Props) {
    const [View, setView] = useState(() => loaded);
    const [attempt, setAttempt] = useState(1);
    const [failed, setFailed] = useState(0);
    useEffect(() => {
      if (View) return;
      let current = true;
      void load().then(
        (component) => {
          loaded = component;
          if (current) setView(() => component);
        },
        () => {
          if (current) setFailed(attempt);
        }
      );
      return () => {
        current = false;
      };
    }, [attempt, View]);
    if (View) return <View {...props} />;
    return fallback(
      props,
      failed
        ? { loading: failed !== attempt, retry: () => setAttempt(attempt + 1) }
        : undefined
    );
  };
}

export function loadDialog<Props extends { close: () => void }>(
  load: () => Promise<ComponentType<Props>>
) {
  return loadView(load, ({ close }, failure) =>
    failure ? <DialogLoadError close={close} {...failure} /> : null
  );
}

export function DialogLoadError({
  close,
  loading,
  retry,
}: Retry & { close: () => void }) {
  return (
    <Modal
      title={workspace.loadFailed}
      command={
        loading ? <Loading>{workspace.loading}</Loading> : workspace.retry
      }
      labels={[workspace.retry, workspace.loading]}
      disabled={loading}
      onClose={close}
      onSubmit={retry}
    >
      <p>{workspace.loadHelp}</p>
    </Modal>
  );
}

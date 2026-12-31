import { useEffect, useState } from 'react';
import { Loading, Modal } from '../editor/Surfaces';
import type { AppImageSetup } from './appImageSetup';
import { shortcut } from './messages.en-US';

export function AppImageOffer({ setup }: { setup: AppImageSetup }) {
  const [path, setPath] = useState<string>();
  useEffect(() => {
    // An unavailable desktop integration must never block opening the editor.
    void setup.offer().then(
      (image) => {
        if (image) setPath(image);
      },
      () => {}
    );
  }, [setup]);

  if (!path) return null;
  return (
    <AppImageDialog
      path={path}
      setup={setup}
      close={() => setPath(undefined)}
    />
  );
}

export function AppImageDialog({
  path,
  setup,
  close,
}: {
  path: string;
  setup: AppImageSetup;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const filename = path.lastIndexOf('/') + 1;
  async function add() {
    setBusy(true);
    if (await setup.add().catch(() => false)) {
      close();
      return;
    }
    setError(shortcut.failed);
    setBusy(false);
  }
  return (
    <Modal
      title={shortcut.title}
      illustration='/celsus.png'
      size='medium'
      command={busy ? <Loading>{shortcut.adding}</Loading> : shortcut.add}
      labels={[shortcut.add, shortcut.adding]}
      dismiss={shortcut.skip}
      busy={busy}
      error={error}
      onSubmit={() => void add()}
      onClose={() => {
        setup.skip();
        close();
      }}
    >
      <p>{shortcut.detail}</p>
      <bdi className='appimage-path' dir='ltr'>
        {path.slice(0, filename)}
        <wbr />
        {path.slice(filename)}
      </bdi>
    </Modal>
  );
}

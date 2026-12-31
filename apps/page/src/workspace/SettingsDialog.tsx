import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { version as graderVersion } from '../../../../packages/grader/package.json';
import { version } from '../../package.json';
import { Modal } from '../editor/Surfaces';
import { editor } from '../editor/messages.en-US';
import { isDesktop } from '../library/platform';
import type { UpdateState } from './desktopUpdates';
import {
  UpdateButton,
  updateAction,
  updateLabels,
  type UpdateAction,
} from './UpdateButton';
import { ExternalLink } from './ExternalLink';
import { legalUrl } from './LegalLinks';
import { legal, settings as t, workspace } from './messages.en-US';

// Keep the subscription here so download progress never rerenders the editor.
export function SettingsControl({
  open,
  setOpen,
  toolbar,
  restartBlocked,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  toolbar: HTMLElement | null;
  restartBlocked?: string;
}) {
  const [state, setState] = useState<UpdateState>();
  const bridge = isDesktop ? window.gtPageUpdates : undefined;
  useEffect(() => {
    if (!bridge) return;
    const stop = bridge.listen(setState);
    const unsubscribe = bridge.onOpen(() => {
      if (!document.querySelector('dialog:modal')) setOpen(true);
    });
    return () => {
      stop();
      unsubscribe();
    };
  }, [bridge, setOpen]);
  const update = bridge && state && updateAction(state, bridge, restartBlocked);
  return (
    <>
      {update &&
        toolbar &&
        createPortal(
          <UpdateButton update={update} openSettings={() => setOpen(true)} />,
          toolbar
        )}
      {open && <SettingsDialog update={update} close={() => setOpen(false)} />}
    </>
  );
}

export function SettingsDialog({
  close,
  update,
}: {
  close: () => void;
  update?: UpdateAction;
}) {
  return (
    <Modal
      title={workspace.settings}
      dismiss={update ? editor.close : null}
      size={update ? 'medium' : 'small'}
      command={update?.command}
      labels={updateLabels}
      status={update?.status}
      error={update?.error}
      disabled={update && !update.run}
      busy={update?.state.phase === 'installing'}
      onSubmit={update?.run}
      onClose={close}
    >
      <dl className='about'>
        <div>
          <dt>{t.app}</dt>
          <dd>{update?.state.current ?? version}</dd>
        </div>
        <div>
          <dt>{t.grader}</dt>
          <dd>{graderVersion}</dd>
        </div>
      </dl>
      <div className='about-links'>
        <ExternalLink href={legalUrl('terms')}>
          {legal.terms.title}
        </ExternalLink>
        <ExternalLink href={legalUrl('privacy')}>
          {legal.privacy.title}
        </ExternalLink>
        <ExternalLink href='https://github.com/generaltranslation/gt.page'>
          {workspace.viewGithub}
        </ExternalLink>
      </div>
    </Modal>
  );
}

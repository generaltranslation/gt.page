import { X } from 'lucide-react';
import { Modal } from '../editor/Surfaces';
import { editor } from '../editor/messages.en-US';
import { dialog, workspace } from './messages.en-US';
import type { LinkPrompt } from './useDocumentLinks';

export function DocumentLinkDialog({
  prompt,
  close,
}: {
  prompt: LinkPrompt;
  close: () => void;
}) {
  return (
    <Modal label={prompt.title} onClose={close} onSubmit={prompt.proceed}>
      <div className='dialog-content link-dialog'>
        <div className='row-between'>
          <h2>{prompt.title}</h2>
          <button type='button' onClick={close} aria-label={dialog.close}>
            <X size={16} />
          </button>
        </div>
        <p>
          {prompt.message}{' '}
          <a href={prompt.url} target='_blank' rel='noreferrer'>
            {workspace.viewOriginal}
          </a>
        </p>
        <div className='dialog-actions'>
          <button type='button' onClick={close}>
            {editor.cancel}
          </button>
          <button
            type='submit'
            className='dark-button'
            onPointerEnter={prompt.prepare}
            onFocus={prompt.prepare}
          >
            {prompt.label}
          </button>
        </div>
      </div>
    </Modal>
  );
}

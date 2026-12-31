import { Loading, Modal } from '../editor/Surfaces';
import { GoogleDriveMark } from './BrandMarks';
import { ExternalLink } from './ExternalLink';
import type { LinkPrompt } from './useDocumentLinks';

const drive = 'Google Drive';

// A command that opens Google Drive leads with its logo.
function mark(label: string) {
  if (!label.includes(drive)) return label;
  return (
    <>
      <GoogleDriveMark />
      {label}
    </>
  );
}

export function DocumentLinkDialog({
  prompt,
  close,
}: {
  prompt: LinkPrompt;
  close: () => void;
}) {
  return (
    <Modal
      key={prompt.title}
      title={prompt.title}
      command={
        prompt.busy ? <Loading>{prompt.pending}</Loading> : mark(prompt.label)
      }
      labels={[prompt.label, prompt.pending].map(mark)}
      disabled={prompt.busy}
      error={prompt.error}
      prepare={prompt.prepare}
      onClose={close}
      onSubmit={prompt.proceed}
    >
      <p>{prompt.message}</p>
      <ExternalLink href={prompt.url}>{prompt.view}</ExternalLink>
    </Modal>
  );
}

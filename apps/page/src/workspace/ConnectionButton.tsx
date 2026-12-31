import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Loading } from '../editor/Surfaces';
import { workspace } from './messages.en-US';
import { Spinner } from './Spinner';

type Props = {
  mark: ReactNode;
  label: string;
  busy?: boolean;
  disabled?: boolean;
  signIn?:
    | false
    | {
        label?: string;
        cancel: string;
        onCancel: () => void;
      };
  busyLabel?: string;
  error?: string;
  title?: string;
  onPrepare?: () => void;
  onClick: () => void;
  onEscape?: () => void;
};

export function ConnectionButton({
  mark,
  label,
  busy,
  disabled,
  signIn,
  busyLabel,
  error,
  title,
  onPrepare,
  onClick,
  onEscape,
}: Props) {
  const progress = signIn
    ? (signIn.label ?? workspace.finishSignIn)
    : busy && busyLabel;
  // Keep the opener focused during sign-in so the dialog can return focus
  // to it, unless the writer has moved on to another control.
  const waiting = busy || !!signIn;
  return (
    <>
      <div className='connection-button'>
        <button
          type='button'
          disabled={disabled}
          aria-disabled={waiting || undefined}
          aria-busy={waiting || undefined}
          title={title}
          onFocus={onPrepare}
          onPointerEnter={onPrepare}
          onClick={waiting ? undefined : onClick}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onEscape?.();
          }}
        >
          {busy && !progress ? <Spinner /> : mark}
          {progress ? <Loading>{progress}</Loading> : label}
        </button>
        {signIn && (
          <button
            type='button'
            disabled={busy}
            aria-label={signIn.cancel}
            title={signIn.cancel}
            onClick={signIn.onCancel}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {error && (
        <div role='alert' className='assistant-help'>
          {error}
        </div>
      )}
    </>
  );
}

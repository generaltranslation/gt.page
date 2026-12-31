import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Loading } from '../editor/Surfaces';
import { workspace } from './messages.en-US';

type Props = {
  mark: ReactNode;
  label: string;
  cancel: string;
  busy?: boolean;
  disabled: boolean;
  pending?: boolean;
  pendingLabel?: string;
  busyLabel?: string;
  error?: string;
  title?: string;
  onPrepare?: () => void;
  onConnect: () => void;
  onCancel: () => void;
};

export function BrowserSignIn({
  mark,
  label,
  cancel,
  busy,
  disabled,
  pending,
  pendingLabel = workspace.finishSignIn,
  busyLabel = label,
  error,
  title,
  onPrepare,
  onConnect,
  onCancel,
}: Props) {
  return (
    <>
      <div className='browser-sign-in'>
        <button
          type='button'
          disabled={disabled || pending}
          aria-disabled={busy || undefined}
          title={title}
          onFocus={onPrepare}
          onPointerEnter={onPrepare}
          onClick={busy ? undefined : onConnect}
        >
          {mark}
          {pending ? (
            <Loading>{pendingLabel}</Loading>
          ) : busy ? (
            <Loading>{busyLabel}</Loading>
          ) : (
            label
          )}
        </button>
        {pending && (
          <button
            type='button'
            disabled={busy}
            aria-label={cancel}
            title={cancel}
            onClick={onCancel}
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

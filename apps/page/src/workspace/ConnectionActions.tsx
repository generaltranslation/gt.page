import { useId, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { workspace } from './messages.en-US';

// Ending a connection looks the same for every account. Pass it to Modal.
export function disconnectAction(name: string, onClick: () => void) {
  return { label: workspace.disconnect, name, onClick };
}

export function ConnectionAction({
  icon: Icon,
  label,
  details = [],
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  details?: readonly string[];
  // Leave it out for the row that runs the dialog's onSubmit.
  onClick?: () => void;
}) {
  const id = useId();
  return (
    <button
      type={onClick ? 'button' : 'submit'}
      className='connection-action'
      aria-labelledby={id}
      aria-describedby={details.length ? id + '-details' : undefined}
      onClick={onClick}
    >
      <Icon size={16} aria-hidden='true' />
      <span>
        <span id={id}>{label}</span>
        {!!details.length && (
          <span id={id + '-details'} className='connection-details'>
            {details.map((text) => (
              <span key={text} className='ellipsis' title={text}>
                {text}
              </span>
            ))}
          </span>
        )}
      </span>
    </button>
  );
}

// One setting: its name, its control on the same line and what it does.
export function ConnectionSetting({
  label,
  control,
  children,
}: {
  label: ReactNode;
  control: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className='connection-setting'>
      <div>
        {label}
        {control}
      </div>
      {children}
    </div>
  );
}

// A heading with another way to choose the value beside it.
export function ConnectionLabel({
  label,
  command,
  disabled,
  onClick,
}: {
  label: string;
  command: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <div>
      <h3>{label}</h3>
      <button
        type='button'
        className='link-button'
        disabled={disabled}
        onClick={onClick}
      >
        {command}
      </button>
    </div>
  );
}

export function ConnectionSwitch({
  label,
  help,
  checked,
  disabled,
  onChange,
  children,
}: {
  label: string;
  help: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <ConnectionSetting
      label={<label htmlFor={id}>{label}</label>}
      control={
        <input
          id={id}
          type='checkbox'
          role='switch'
          aria-describedby={id + '-help'}
          checked={checked}
          aria-checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      }
    >
      <p id={id + '-help'}>{help}</p>
      {children}
    </ConnectionSetting>
  );
}

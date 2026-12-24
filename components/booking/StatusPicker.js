import FieldLabel from '../FieldLabel';
import { Tag } from '@phosphor-icons/react';
import { STATUS_ICON } from '../StatusBadge';
import { useSettings } from '../SettingsProvider';
import { statusColor } from '../../lib/colors';
import { STATUS_OPTIONS } from '../../lib/status';

// The booking status as buttons. The chosen one wears exactly the colour that status has on the calendar (confirmed green, on hold
// yellow, finished or cancelled grey), never a brighter one; the others are plain.
// hideLabel: no visible "Status" (it stays for screen readers, as `name`). only: just these two choices, side by side and 48px tall.
export default function StatusPicker({ value, onChange, hideLabel = false, only, name = 'Status' }) {
  const { settings } = useSettings();
  return (
    <fieldset>
      {hideLabel ? <legend className="sr-only">{name}</legend> : <FieldLabel as="legend" icon={Tag}>Status</FieldLabel>}
      <div className="grid grid-cols-2 gap-2">
        {STATUS_OPTIONS.filter(([key]) => !only || only.includes(key)).map(([key, label]) => {
          const c = statusColor(key, settings);
          const on = value === key;
          const Icon = STATUS_ICON[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(key)}
              className={`btn gap-2 px-2 transition-colors duration-150 ease-[ease] ${only ? 'min-h-12 justify-center' : 'justify-start'} ${on ? 'font-semibold' : ''}`}
              style={on ? { backgroundColor: c.bg, borderColor: c.border } : undefined}
            >
              <Icon size={18} aria-hidden="true" className="shrink-0" />
              {only && key === 'on_hold' ? 'On Hold' : label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

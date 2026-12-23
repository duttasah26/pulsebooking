import FieldLabel from '../FieldLabel';
import { GlideRing, useGlide } from './formParts';
import { Tag } from '@phosphor-icons/react';
import { STATUS_ICON } from '../StatusBadge';
import { useSettings } from '../SettingsProvider';
import { statusColor } from '../../lib/colors';
import { STATUS_OPTIONS } from '../../lib/status';

// The booking status as coloured buttons: each wears the colour that status has on the calendar (confirmed green,
// on hold yellow with a dashed edge, finished or cancelled grey). The chosen one shows a tick.
// hideLabel: the form already has a heading that says Status (it stays for screen readers).
export default function StatusPicker({ value, onChange, hideLabel = false, only }) {
  const { settings } = useSettings();
  const [box, ring] = useGlide();
  return (
    <fieldset>
      {hideLabel ? <legend className="sr-only">Status</legend> : <FieldLabel as="legend" icon={Tag}>Status</FieldLabel>}
      <div ref={box} className="relative grid grid-cols-2 gap-2">
        <GlideRing ring={ring} />
        {STATUS_OPTIONS.filter(([key]) => !only || only.includes(key)).map(([key, label]) => {
          const c = statusColor(key, settings);
          const on = value === key;
          const Icon = STATUS_ICON[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              data-picked={on ? '' : undefined}
              onClick={() => onChange(key)}
              className={`btn justify-start gap-2 px-2 ${key === 'on_hold' ? 'border-dashed' : ''} ${on ? 'font-semibold' : ''}`}
              style={{ backgroundColor: c.bg, borderColor: c.border }}
            >
              <Icon size={18} aria-hidden="true" className="shrink-0" />
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

import { Check, Clock, Trash, XCircle } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from './StayIcons';
import { STATUS_LABEL } from '../lib/status';

// Status is shown with an icon as well as text, so it never depends on colour alone. The colours match the calendar:
// Confirmed green, On hold straw (dashed edge), Checked in solid green, Checked out grey, Cancelled and Deleted red.
export const STATUS_ICON = { confirmed: Check, on_hold: Clock, checked_in: CheckInIcon, checked_out: CheckOutIcon, cancelled: XCircle };
// A badge often sits on a coloured card, and in dark the soft fills are see-through tints, so each one is laid over the page surface first:
// the badge keeps its own clean colour whatever is under it (in light the fills are solid, so nothing changes).
const over = (token) => `bg-surface dark:bg-surface/70 bg-[image:linear-gradient(var(--${token}),var(--${token}))]`;
const TONE = {
  confirmed: `border-transparent ${over('ok-soft')} text-ok-text`,
  on_hold: `border-dashed border-hold-edge ${over('hold')} text-hold-ink`,
  checked_in: 'border-transparent bg-accent text-accent-ink',
  checked_out: 'border-transparent bg-surface-2 text-muted',
  cancelled: `border-transparent ${over('danger-soft')} text-danger`,
  deleted: `border-transparent ${over('danger-soft')} text-danger`,
};

// tickOnPhone: in a list row on a phone, Confirmed (the usual case) is only its tick, beside the name; the word stays for screen readers.
// tickOnly: the same at any width, for a phone held sideways, which is wider than the tickOnPhone break.
export default function StatusBadge({ status, deleted = false, tickOnPhone = false, tickOnly = false, children }) {
  const tick = (tickOnPhone || tickOnly) && !deleted && !children && status === 'confirmed';
  const Icon = deleted ? Trash : STATUS_ICON[status] ?? Check;
  const tone = TONE[deleted ? 'deleted' : status] ?? TONE.checked_out;
  return (
    <span className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-sm font-semibold leading-5 transition-colors duration-300 ${tone} ${tick ? (tickOnly ? 'px-1' : 'max-sm:px-1') : ''}`}>
      {/* The tick is a lone thin line even in bold, so it is drawn a little larger with a stroke around it. */}
      <Icon size={Icon === Check ? 16 : 14} weight="bold" aria-hidden="true" className="shrink-0" {...(Icon === Check ? { stroke: 'currentColor', strokeWidth: 14, strokeLinejoin: 'round' } : {})} />
      {tick ? <span className={tickOnly ? 'sr-only' : 'max-sm:sr-only'}>{STATUS_LABEL[status]}</span> : children ?? STATUS_LABEL[status]}
    </span>
  );
}

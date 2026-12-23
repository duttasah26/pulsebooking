import { Bed, Moon } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import CountTo from '../CountTo';

// Arrivals, departures and stays at a glance, as one plain line (nothing to press, so nothing that looks like a button).
// It says what it counts (Today, a day you clicked, a room you clicked, or both), then how many rooms are in use out of all of
// them, with the room nights sold so far this month under it. One tile: the label on the left, the lines beside it, 16px of padding on every
// side; it is only as tall as its own two lines, lined up with the top of the toolbar. Arriving and leaving only appear when there is one, so a quiet day is one short line, not three zeros.
// The icons are the same ones the calendar uses for check-in (green) and check-out (brick).
export default function TodaySummary({ label, arriving, leaving, staying, total, monthNights, monthName, inRoom = false, cell = null, loading = false }) {
  // Not loaded yet: the tile's own outline, so the header keeps its shape and shows no number that is not true.
  if (loading) return <div aria-hidden="true" className="skeleton h-[4.5rem] w-96 rounded-lg" />;
  const part = (Icon, tone, text) => (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <Icon size={18} aria-hidden="true" className={tone} />
      {text}
    </span>
  );
  return (
    <div aria-live="polite" className="inline-flex items-stretch gap-4 rounded-lg bg-surface-2 px-4 py-3 text-[0.9375rem] leading-5 text-muted">
      {/* The label: "Today", or the day you clicked, with the room on the next line ("Tue 10 Nov" over "Room 201"), in a cell with a minimum
          width, so the tile keeps about the same size whatever is chosen. */}
      <span className="flex shrink-0 flex-col items-start justify-center self-stretch whitespace-nowrap border-r border-line pr-4 font-semibold text-ink">
        {label.split(', ')[0]}
        {label.includes(', ') && <span className="text-[0.8125rem] font-medium text-muted">{label.split(', ').slice(1).join(', ')}</span>}
      </span>
      <div className="flex flex-col justify-center gap-2">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {cell ? part(Bed, 'text-muted', cell.free ? <span className="font-semibold text-ink">Free</span> : <><span className="font-semibold text-ink">{cell.name || 'On hold'}</span> staying</>) : part(Bed, 'text-muted', total ? <><span className="font-mono text-base font-semibold text-ink"><CountTo value={staying} /></span> of {total} rooms in use</> : <><span className="font-mono text-base font-semibold text-ink"><CountTo value={staying} /></span> staying</>)}
          {arriving > 0 && part(CheckInIcon, 'text-ok-text', <><span className="font-mono text-base font-semibold text-ink"><CountTo value={arriving} /></span> arriving</>)}
          {leaving > 0 && part(CheckOutIcon, 'text-danger', <><span className="font-mono text-base font-semibold text-ink"><CountTo value={leaving} /></span> leaving</>)}
        </p>
        {monthNights != null && (
          <p>{part(Moon, 'text-muted', <><span className="font-mono text-base font-semibold text-ink"><CountTo value={monthNights} /></span> {inRoom ? 'nights' : 'room nights'} in {monthName}</>)}</p>
        )}
      </div>
    </div>
  );
}

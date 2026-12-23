import { useRef } from 'react';
import { useHoldStep, useSlide } from './useDaySlide';
import { CaretLeft, CaretRight, Clock } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import { useSettings } from '../SettingsProvider';
import NoteLine from '../NoteLine';
import RollNumber from '../RollNumber';
import { formatTime } from '../TimeSelect';
import { roomShade } from '../../lib/colors';
import { addDays, dayOfMonth, diffDays, fmtDayMonth, fmtLong, fmtWeekday, isWeekend, nightsLabel, today } from '../../lib/dates';

/*
  The Day tab: the front desk's view of one date, with a strip of days to move through.
    The strip: three days before and three after, each with how many arrive and leave. Tap one to go there; the arrows or a
    swipe sideways on the lists move one day. Today has a green ring.
    The lists: Arriving, Leaving, Staying tonight, Free rooms. Every room is a chip in its floor colour (as on the calendar).
    Every line says what is happening in plain words and its own colour: arriving green, leaving red (the check-out colour),
    staying plain, on hold yellow with a dashed edge.
*/

const TIME = (value, fallback) => {
  const t = value || fallback;
  return t ? formatTime(String(t).slice(0, 5)) : '';
};

function RoomChip({ number }) {
  const { settings } = useSettings();
  const shade = roomShade({ number }, settings);
  return (
    <span className="inline-flex min-w-16 shrink-0 items-center justify-center rounded-md px-2 py-1 font-mono text-base font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>
      {number}
    </span>
  );
}

// A booking line. `tone` tints the whole line (arriving green, leaving red, hold yellow); `what` is the plain-words state.
function Row({ b, tone, what, detail, onOpen }) {
  const hold = b.status === 'on_hold';
  const bg = { arriving: 'bg-ok-soft', leaving: 'bg-danger-soft', staying: 'bg-surface', hold: 'bg-hold' }[hold ? 'hold' : tone];
  const whatTone = tone === 'leaving' && !hold ? 'text-danger' : tone === 'arriving' && !hold ? 'text-ok-text' : '';
  // On a phone the state ("Leaves tomorrow", "at 1:00 PM") is a line under the details instead of a column at the right, so the
  // name and the dates keep the width of the row and nothing is cut.
  return (
    <li>
      <button data-bid={b.id}
        type="button"
        onClick={() => onOpen(b)}
        className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-[filter] duration-150 hover:brightness-95 sm:gap-4 ${bg} ${hold ? 'border-y border-dashed border-hold-edge' : ''}`}
      >
        <RoomChip number={b.room_number} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold [overflow-wrap:break-word] sm:truncate">{b.name}</span>
          <span className="block text-[0.9375rem] text-muted">{detail}</span>
          <span className={`block text-[0.9375rem] font-semibold sm:hidden ${whatTone}`}>
            {what}
            {hold && <span className="text-hold-ink">{what ? ', on hold' : 'On hold'}</span>}
          </span>
          <NoteLine tinted={bg !== 'bg-surface'} className="mt-1">{b.notes}</NoteLine>
        </span>
        <span className={`hidden shrink-0 text-right text-base font-semibold sm:block ${whatTone}`}>
          {what}
          {hold && <span className="block text-sm font-semibold text-hold-ink">On hold</span>}
        </span>
      </button>
    </li>
  );
}

function Section({ title, count, icon: Icon, tone = '', empty, children }) {
  return (
    <section className="overflow-hidden rounded-lg border border-line bg-surface">
      <h3 className="t-headline flex items-center gap-2 border-b border-line px-4 py-3">
        {Icon && <Icon size={20} aria-hidden="true" className={tone} />} {title} <span className="ml-auto font-mono text-base text-muted"><RollNumber value={count} /></span>
      </h3>
      {count === 0 ? <p className="px-4 py-4 text-base text-muted">{empty}</p> : <ul className="divide-y divide-line">{children}</ul>}
    </section>
  );
}

export default function DayView({ date, rooms, bookings, onOpen, onCreate, onDate }) {
  const { settings } = useSettings();
  const live = bookings.filter((b) => b.status !== 'cancelled'); // on-hold bookings count: they block the room
  const on = (d) => ({
    arriving: live.filter((b) => b.check_in === d),
    leaving: live.filter((b) => b.check_out === d),
    staying: live.filter((b) => b.check_in <= d && b.check_out > d),
  });
  const day = on(date);
  const busy = new Set(day.staying.map((b) => b.room_id));
  const freeRooms = rooms.filter((r) => !busy.has(r.id));
  const todayStr = today();

  // Swipe sideways on the lists to move a day (vertical scrolling is left alone).
  const swipe = useRef(null);
  const onTouchStart = (e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !onDate) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) onDate(addDays(date, dx < 0 ? 1 : -1));
  };

  const days = Array.from({ length: 7 }, (_, i) => addDays(date, i - 3));

  // The strip glides by the days it moved; the lists below glide in from the side you moved towards.
  const stripRef = useRef(null);
  const bodyRef = useRef(null);
  const delta = (from, to) => diffDays(from, to);
  useSlide(stripRef, date, { delta, unit: (el) => el.firstElementChild.offsetWidth + 4, max: 7, duration: 320 });
  useSlide(bodyRef, date, { delta, distance: 28, fade: true, duration: 360 });
  // Hold an arrow or a day card to keep moving that way.
  const hold = useHoldStep();

  return (
    <div className="space-y-4">
      {onDate && (
        <nav aria-label="Days" className="flex items-stretch gap-2">
          <button type="button" className="btn btn-quiet btn-icon h-auto shrink-0 self-stretch upright:hidden" aria-label="Day before" {...hold('prev', () => onDate(addDays(date, -1)))}>
            <CaretLeft className="ico-left" size={22} aria-hidden="true" />
          </button>
          <div className="-m-1 min-w-0 flex-1 overflow-hidden p-1">
          <ol ref={stripRef} className="grid grid-cols-7 gap-1 max-[399px]:gap-0">
            {days.map((d, i) => {
              const c = on(d);
              const sel = d === date;
              return (
                <li key={i}>
                  <button
                    type="button"
                    {...hold(`day-${i}`, () => onDate(addDays(date, Math.sign(i - 3))), () => onDate(d))}
                    aria-current={sel ? 'date' : undefined}
                    aria-label={`${fmtLong(d)}: ${c.arriving.length} arriving, ${c.leaving.length} leaving`}
                    className={`flex min-h-20 w-full flex-col items-center justify-center rounded-lg border-2 p-0.5 leading-tight select-none transition-[background-color,border-color] duration-150 ease-out ${
                      sel ? 'border-ink bg-surface shadow-sm' : `border-transparent ${isWeekend(d) ? 'bg-surface-2' : 'bg-surface'} hover:bg-surface-2`
                    }`}
                  >
                    {/* Today is the solid green stamp; a chosen day that is not today is ink. */}
                    <span data-today-stamp={d === todayStr || undefined} className={`flex w-full flex-col items-center py-1 ${d === todayStr ? 'today-stamp !rounded-sm' : sel ? 'rounded-sm bg-bar text-on-ink' : ''}`}>
                      <span className={`text-sm ${d === todayStr || sel ? '' : 'text-muted'}`}>{fmtWeekday(d)}</span>
                      <span className="font-mono text-lg font-bold leading-6">{dayOfMonth(d)}</span>
                    </span>
                    <span aria-hidden="true" className="flex gap-1 text-sm font-semibold sm:gap-2">
                      <span className="text-ok-text">{c.arriving.length ? `+${c.arriving.length}` : ''}</span>
                      <span className="text-danger">{c.leaving.length ? `-${c.leaving.length}` : ''}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          </div>
          <button type="button" className="btn btn-quiet btn-icon h-auto shrink-0 self-stretch upright:hidden" aria-label="Day after" {...hold('next', () => onDate(addDays(date, 1)))}>
            <CaretRight className="ico-right" size={22} aria-hidden="true" />
          </button>
        </nav>
      )}

      <div ref={bodyRef} className="space-y-4">
        <p className="sr-only" role="status" aria-live="polite">{fmtLong(date)}</p>
      <div className="grid gap-4 lg:grid-cols-2" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ touchAction: 'pan-y' }}>
        <Section title="Arriving" count={day.arriving.length} icon={CheckInIcon} tone="text-ok-text" empty="Nobody arrives this day.">
          {day.arriving.map((b) => (
            <Row key={b.id} b={b} tone="arriving" onOpen={onOpen} what={TIME(b.check_in_time, settings.checkInTime) ? `at ${TIME(b.check_in_time, settings.checkInTime)}` : 'Arriving'} detail={`${nightsLabel(b.nights)}, leaves ${fmtDayMonth(b.check_out)}`} />
          ))}
        </Section>
        <Section title="Leaving" count={day.leaving.length} icon={CheckOutIcon} tone="text-danger" empty="Nobody leaves this day.">
          {day.leaving.map((b) => (
            <Row key={b.id} b={b} tone="leaving" onOpen={onOpen} what={TIME(b.check_out_time, settings.checkOutTime) ? `by ${TIME(b.check_out_time, settings.checkOutTime)}` : 'Leaving'} detail={`Arrived ${fmtDayMonth(b.check_in)}, ${nightsLabel(b.nights)}`} />
          ))}
        </Section>
        <Section title="Staying tonight" count={day.staying.length} empty="Nobody is staying tonight.">
          {day.staying.map((b) => (
            <Row key={b.id} b={b} tone="staying" onOpen={onOpen} what={b.check_out === addDays(date, 1) ? 'Leaves tomorrow' : `Until ${fmtDayMonth(b.check_out)}`} detail={`${fmtDayMonth(b.check_in)} to ${fmtDayMonth(b.check_out)}`} />
          ))}
        </Section>
        <Section title="Free rooms" count={freeRooms.length} empty="Every room is taken.">
          <li className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4">
            {freeRooms.map((r) => {
              const shade = roomShade(r, settings);
              // No onCreate (a phone): free rooms are only shown. Bookings there are made in the form.
              if (!onCreate) {
                return (
                  <div key={r.id} className="flex min-h-16 items-center justify-center rounded-lg border border-line bg-surface-2 px-1 py-2" aria-label={`Room ${r.number} is free`} role="img">
                    <span className="rounded-md px-2 font-mono text-base font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>{r.number}</span>
                  </div>
                );
              }
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onCreate({ roomIds: [r.id], checkIn: date, checkOut: addDays(date, 1) })}
                  className="btn group relative h-auto min-h-16 flex-col justify-center px-1 py-2"
                  aria-label={`Room ${r.number} is free. Hold it for tonight`}
                  title="Hold this room for tonight"
                >
                  <span className="rounded-md px-2 font-mono text-base font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>{r.number}</span>
                  <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-1 flex items-center justify-center gap-1 text-xs font-medium text-hold-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Clock size={12} /> Hold</span>
                </button>
              );
            })}
          </li>
        </Section>
      </div>
      </div>
    </div>
  );
}

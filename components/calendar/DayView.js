import { useRef } from 'react';
import { useHoldStep, useSlide } from './useDaySlide';
import { Clock } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import { useSettings } from '../SettingsProvider';
import NoteLine from '../NoteLine';
import RollNumber from '../RollNumber';
import { formatTime } from '../TimeSelect';
import { roomShade } from '../../lib/colors';
import { addDays, dayOfMonth, diffDays, fmtDayMonth, fmtLong, fmtWeekday, isWeekend, nightsLabel, today } from '../../lib/dates';

/*
  The Day tab: the front desk's view of one date, with a strip of days to move through.
    The strip: three days before and three after, each with how many arrive and leave. Tap one to go there; a swipe
    sideways on the lists moves one day, as the arrows in the bar above do. The chosen day is filled (green for today).
    The lists: Arriving, Leaving, Staying tonight, Free rooms. Every room is a chip in its floor colour (as on the calendar).
    Every line wears its own colour: arriving teal, leaving red, staying plain, on hold yellow.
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

// A booking line: the room, who and which nights, and at the right end the one thing to know (the time, or that they leave tomorrow).
// Arriving lines are teal and leaving ones red all the way across, a hold yellow.
function Row({ b, tone, what, detail, onOpen }) {
  const hold = b.status === 'on_hold';
  const bg = { arriving: 'bg-ok-soft', leaving: 'bg-danger-soft', hold: 'bg-hold' }[hold ? 'hold' : tone] ?? '';
  const whatTone = { arriving: 'text-ok-text', leaving: 'text-danger' }[tone] ?? '';
  return (
    <li>
      <button data-bid={b.id}
        type="button"
        onClick={() => onOpen(b)}
        className={`flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-[filter,background-color] duration-150 sm:gap-4 ${bg ? `${bg} hover:brightness-95 active:brightness-90` : 'hover:bg-surface-2 active:bg-tint'}`}
      >
        <RoomChip number={b.room_number} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold [overflow-wrap:break-word] sm:truncate">{b.name}</span>
          <span className="block text-[0.9375rem] text-muted">{detail}</span>
          <NoteLine tinted={Boolean(bg)} className="mt-1">{b.notes}</NoteLine>
        </span>
        <span className="shrink-0 whitespace-nowrap text-right text-base font-semibold">
          {what && <span className={`block ${hold ? '' : whatTone}`}>{what}</span>}
          {hold && <span className="block text-[0.9375rem] text-hold-ink">On hold</span>}
        </span>
      </button>
    </li>
  );
}

function Section({ title, count, icon: Icon, tone = '', className = '', empty, children }) {
  return (
    <section className={`overflow-hidden rounded-lg border border-line bg-surface ${className}`}>
      <h3 className="t-headline flex items-center gap-2 border-b border-line px-4 py-3">
        {Icon && <Icon size={20} aria-hidden="true" className={tone} />} {title} <span className="ml-auto font-mono text-base"><RollNumber value={count} /></span>
      </h3>
      {count === 0 ? <p className="p-4 text-base text-muted">{empty}</p> : <ul className="divide-y divide-line">{children}</ul>}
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
  // Hold a day card to keep moving that way.
  const hold = useHoldStep();

  return (
    <div className="space-y-4">
      {onDate && (
        // The arrows for one day back or on are in the bar above, beside today.
        <nav aria-label="Days" className="overflow-hidden rounded-lg border border-line bg-surface p-1">
          <ol ref={stripRef} className="grid grid-cols-7 gap-1 max-[399px]:gap-0">
            {days.map((d, i) => {
              const c = on(d);
              const sel = d === date;
              const now = d === todayStr;
              return (
                <li key={i}>
                  <button
                    type="button"
                    {...hold(`day-${i}`, () => onDate(addDays(date, Math.sign(i - 3))), () => onDate(d))}
                    aria-current={sel ? 'date' : undefined}
                    aria-label={`${fmtLong(d)}: ${c.arriving.length} arriving, ${c.leaving.length} leaving`}
                    data-today-stamp={now || undefined}
                    className={`flex min-h-20 w-full select-none flex-col items-center justify-center rounded-md transition-colors duration-150 ${
                      sel ? (now ? 'bg-accent text-accent-ink' : 'bg-bar text-on-ink') : `${isWeekend(d) ? 'bg-surface-2' : ''} hover:bg-tint`
                    }`}
                  >
                    {/* The chosen day is filled: green when it is today, dark otherwise. Today, when another day is chosen, keeps its green words. */}
                    <span className={`text-sm leading-5 ${sel ? '' : now ? 'font-semibold text-accent-text' : 'text-muted'}`}>{fmtWeekday(d)}</span>
                    <span className={`font-mono text-lg font-bold leading-6 ${!sel && now ? 'text-accent-text' : ''}`}>{dayOfMonth(d)}</span>
                    <span aria-hidden="true" className="flex h-5 gap-1 text-sm font-semibold leading-5 sm:gap-2">
                      {c.arriving.length > 0 && <span className={sel ? '' : 'text-ok-text'}>+{c.arriving.length}</span>}
                      {c.leaving.length > 0 && <span className={sel ? '' : 'text-danger'}>-{c.leaving.length}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <div ref={bodyRef} className="space-y-4">
        <p className="sr-only" role="status" aria-live="polite">{fmtLong(date)}</p>
      {/* Two columns that each stack their own cards, so a short list never leaves a hole beside a long one. One column below that, in the order of the day. */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ touchAction: 'pan-y' }}>
        <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-4">
          <Section title="Arriving" count={day.arriving.length} icon={CheckInIcon} tone="text-ok-text" className="max-lg:order-1" empty="Nobody arrives this day.">
            {day.arriving.map((b) => (
              <Row key={b.id} b={b} tone="arriving" onOpen={onOpen} what={TIME(b.check_in_time, settings.checkInTime)} detail={`${nightsLabel(b.nights)}, leaves ${fmtDayMonth(b.check_out)}`} />
            ))}
          </Section>
          <Section title="Staying tonight" count={day.staying.length} className="max-lg:order-3" empty="Nobody is staying tonight.">
            {day.staying.map((b) => (
              <Row key={b.id} b={b} onOpen={onOpen} what={b.check_out === addDays(date, 1) ? 'Leaves tomorrow' : ''} detail={<><span className="font-semibold text-ok-text">{fmtDayMonth(b.check_in)}</span> to <span className="font-semibold text-danger">{fmtDayMonth(b.check_out)}</span></>} />
            ))}
          </Section>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-4">
          <Section title="Leaving" count={day.leaving.length} icon={CheckOutIcon} tone="text-danger" className="max-lg:order-2" empty="Nobody leaves this day.">
            {day.leaving.map((b) => (
              <Row key={b.id} b={b} tone="leaving" onOpen={onOpen} what={TIME(b.check_out_time, settings.checkOutTime)} detail={`${nightsLabel(b.nights)}, arrived ${fmtDayMonth(b.check_in)}`} />
            ))}
          </Section>
          <Section title="Free rooms" count={freeRooms.length} className="max-lg:order-4" empty="Every room is taken.">
            <li className="grid grid-cols-5 gap-2 p-4">
              {freeRooms.map((r) => {
                const shade = roomShade(r, settings);
                const look = { backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` };
                const cls = 'grid min-h-12 place-items-center rounded-md font-mono text-base font-semibold text-ink';
                // No onCreate (a phone): free rooms are only shown. Bookings there are made in the form.
                if (!onCreate) return <span key={r.id} className={cls} style={look}><span><span className="sr-only">Room </span>{r.number}</span></span>;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onCreate({ roomIds: [r.id], checkIn: date, checkOut: addDays(date, 1) })}
                    className={`${cls} group transition-[filter] duration-150 hover:brightness-95 active:brightness-90`}
                    style={look}
                    aria-label={`Room ${r.number} is free. Hold it for tonight`}
                    title="Hold this room for tonight"
                  >
                    <span aria-hidden="true" className="col-start-1 row-start-1 group-hover:opacity-0 group-focus-visible:opacity-0">{r.number}</span>
                    <span aria-hidden="true" className="col-start-1 row-start-1 flex items-center gap-1 font-sans text-[0.9375rem] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"><Clock size={16} weight="bold" /> Hold</span>
                  </button>
                );
              })}
            </li>
          </Section>
        </div>
      </div>
      </div>
    </div>
  );
}

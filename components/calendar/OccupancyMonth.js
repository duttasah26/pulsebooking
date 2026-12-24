import { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../SettingsProvider';
import { useHoldStep, useSlide } from './useDaySlide';
import { roomShade } from '../../lib/colors';
import { addMonths, dayOfMonth, daysInMonth, diffDays, fmtDayMonth, fmtMonth, fmtMonthShort, isWeekend, monthStart, range, today, weekdayIndex } from '../../lib/dates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FLOOR_NAME = { 1: '1st floor', 2: '2nd floor', 3: '3rd floor' };

/*
  The Occupancy tab: a month calendar where every day holds one dot for every room, grouped by floor in the floor colours
  (the same colours as the room numbers on the calendar).
    A filled dot is a room that is taken that night (a hold counts: it blocks the room). A hollow dot is a free room.
    So you see exactly which rooms are free, and how full each floor is, without reading a number.
    The strip on top: this month and the ones either side. Tap one to go there; a swipe sideways on the calendar
    moves one month, as the arrows in the bar above do. Today's number is on green. Tap a day to open it in the Day tab, which lists who is in.
*/
export default function OccupancyMonth({ date, rooms, bookings, onPickDay, onDate }) {
  const { settings } = useSettings();
  const first = monthStart(date);
  const days = range(first, daysInMonth(first));
  const todayStr = today();
  const total = rooms.length;

  // The rooms of each floor, in room order: [{ floor, rooms: [...] }].
  const floors = useMemo(() => {
    const byFloor = new Map();
    for (const r of [...rooms].sort((a, b) => String(a.number).localeCompare(String(b.number), undefined, { numeric: true }))) {
      const f = String(r.number)[0];
      byFloor.set(f, [...(byFloor.get(f) ?? []), r]);
    }
    return [...byFloor.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([floor, list]) => ({ floor, rooms: list, shade: roomShade({ number: `${floor}01` }, settings) }));
  }, [rooms, settings]);

  // The rooms taken each night (on-hold ones count: they block the room).
  const taken = useMemo(() => {
    const sets = days.map(() => new Set());
    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const from = Math.max(0, diffDays(first, b.check_in));
      const to = Math.min(days.length, diffDays(first, b.check_out));
      for (let i = from; i < to; i++) sets[i].add(b.room_id);
    }
    return sets;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings, first]);
  const counts = taken.map((s) => s.size);
  const nightsBooked = counts.reduce((a, n) => a + n, 0); // room-nights taken this month (a hold counts: it blocks the room)
  const nightsPossible = days.length * total;

  // Swipe sideways on the calendar to change month (vertical scrolling is left alone).
  const swipe = useRef(null);
  const onTouchStart = (e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || !onDate) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) onDate(addMonths(first, dx < 0 ? 1 : -1));
  };

  // The strip glides by the months it moved; the calendar glides in from the side you moved towards.
  const stripRef = useRef(null);
  const bodyRef = useRef(null);
  const monthsApart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  useSlide(stripRef, first, { delta: monthsApart, unit: (el) => el.firstElementChild.offsetWidth + 4, max: 5, duration: 320 });
  useSlide(bodyRef, first, { delta: monthsApart, distance: 28, fade: true, duration: 360 });
  const hold = useHoldStep(); // hold a month to keep moving that way

  const months = [-2, -1, 0, 1, 2].map((n) => addMonths(first, n));
  const lead = weekdayIndex(first);

  // The whole month fits on the screen without scrolling: the rows share the height left below the weekday names (less the
  // legend), and the dots get smaller or larger to suit the room each cell has.
  const rows = Math.ceil((lead + days.length) / 7);
  const gridRef = useRef(null);
  const footRef = useRef(null);
  const [cell, setCell] = useState({ w: 120, h: 92 });
  useEffect(() => {
    const measure = () => {
      const el = gridRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const tabbar = document.querySelector('[data-tabbar]')?.offsetHeight ?? 0; // the phone tab bar (0 where it is hidden)
      const under = (footRef.current?.offsetHeight ?? 0) + 16 + (tabbar ? tabbar + 24 : 16); // the line under the days, the card's padding, the page's. 24: New Booking stands above the tab bar
      const gap = window.innerWidth < 640 ? 0 : 4;
      const h = Math.max(44, Math.floor((window.innerHeight - top - under - (rows - 1) * gap) / rows));
      const w = Math.floor((el.clientWidth - 6 * gap) / 7);
      setCell((c) => (c.w === w && c.h === h ? c : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure); // the booking panel opening or closing changes the width
    ro.observe(gridRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [rows, onDate]);
  // The dots fill what the day number leaves of the cell, both ways, with half a dot between them.
  const tight = cell.h < 60;
  const pad = tight ? 4 : 8;
  const longest = Math.max(1, ...floors.map((f) => f.rooms.length));
  const lines = Math.max(1, floors.length);
  const dot = Math.max(4, Math.min(14, Math.floor(Math.min((cell.w - 2 * pad) / (longest * 1.5 - 0.5), (cell.h - 2 * pad - (tight ? 18 : 28)) / (lines * 1.5 - 0.5)))));
  const gap = Math.max(1.5, dot / 2);

  return (
    <div className="space-y-4 upright:space-y-2">
      {onDate && (
        // The arrows for one month back or on are in the bar above, beside today.
        <nav aria-label="Months" className="overflow-hidden rounded-lg border border-line bg-surface p-1">
          <ol ref={stripRef} className="grid grid-cols-5 gap-1">
            {months.map((m, i) => {
              const sel = m === first;
              const now = m === monthStart(todayStr);
              return (
                <li key={i}>
                  <button
                    type="button"
                    {...hold(`month-${i}`, () => onDate(addMonths(first, Math.sign(i - 2))), () => onDate(m))}
                    aria-current={sel ? 'date' : undefined}
                    className={`flex min-h-12 w-full select-none flex-col items-center justify-center rounded-md transition-colors duration-150 ${sel ? (now ? 'bg-accent text-accent-ink' : 'bg-bar text-on-ink') : 'hover:bg-tint'}`}
                  >
                    <span className={`text-base leading-5 ${sel || now ? 'font-semibold' : ''} ${!sel && now ? 'text-accent-text' : ''}`}>{fmtMonthShort(m).replace('Sept', 'Sep')}</span>
                    <span className={`font-mono text-sm leading-4 ${sel ? '' : 'text-muted'}`}>{m.slice(0, 4)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}

      <div ref={bodyRef} className="space-y-4">
        <p className="sr-only" role="status" aria-live="polite">{fmtMonth(first)}</p>
      <div className="overflow-hidden rounded-lg border border-line bg-surface p-2 max-sm:p-1" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ touchAction: 'pan-y' }}>
        <div className="grid grid-cols-7 gap-1 text-sm leading-6 text-muted max-sm:gap-0">
          {WEEKDAYS.map((w) => <span key={w} className="px-2 upright:px-0 upright:text-center">{w}</span>)}
        </div>
        <div ref={gridRef} className="grid grid-cols-7 gap-1 max-sm:gap-0" style={{ gridAutoRows: `${cell.h}px` }}>
          {Array.from({ length: lead }, (_, i) => <span key={`pad-${i}`} />)}
          {days.map((d, i) => {
            const isToday = d === todayStr;
            const past = d < todayStr;
            return (
              <button
                key={d}
                type="button"
                style={{ '--i': i, padding: `${pad}px`, ...(counts[i] > 0 && total > 0 ? { backgroundColor: `color-mix(in srgb, var(--ink) ${Math.round((counts[i] / total) * 12)}%, transparent)` } : null) }} // the fuller the day, the deeper the neutral tint (at most 12%, so the muted text on it stays readable), so a busy day stands out at a glance
                onClick={() => onPickDay(d)}
                aria-label={`${isToday ? 'Today, ' : ''}${fmtDayMonth(d)}: ${counts[i]} of ${total} rooms taken, ${Math.max(0, total - counts[i])} free`}
                className={`cell cell-in flex min-h-0 min-w-0 flex-col items-stretch justify-between overflow-hidden rounded-sm text-left ${isWeekend(d) ? 'bg-surface-2/60' : ''} hover:ring-1 hover:ring-inset hover:ring-line upright:justify-evenly upright:!p-0`}
              >
                <span className="flex items-center justify-between gap-1 upright:justify-center">
                  {/* Today's green is painted round the number (a shadow), so it takes no room: every day's number sits in the same place. */}
                  <span data-today-stamp={isToday || undefined} className={`font-mono font-semibold leading-none ${tight ? 'text-sm' : 'text-base'} ${isToday ? 'rounded-[2px] bg-accent text-accent-ink shadow-[0_0_0_3px_var(--accent)]' : past ? 'text-muted' : ''}`}>{dayOfMonth(d)}</span>
                  <span className="hidden font-mono text-sm leading-none text-muted sm:inline upright:hidden">{counts[i]}/{total}</span>
                </span>
                {/* An upright phone has no room for readable dots: how many rooms are taken, written as on a computer, over a bar that fills. */}
                <span aria-hidden="true" className="hidden flex-col items-center gap-1 upright:flex">
                  <span className={`font-mono text-sm leading-none ${counts[i] ? 'font-semibold' : 'text-muted'}`}>{counts[i]}/{total}</span>
                  <span className="h-1 w-8 overflow-hidden rounded-full bg-line">
                    <span className="block h-full origin-left bg-accent" style={{ transform: `scaleX(${total ? counts[i] / total : 0})` }} />
                  </span>
                </span>
                <span className="flex flex-col upright:hidden" style={{ gap }} aria-hidden="true">
                  {floors.map(({ floor, rooms: list, shade }) => (
                    <span key={floor} className="flex" style={{ gap }}>
                      {list.map((r) => (
                        <span
                          key={r.id}
                          className="block shrink-0 rounded-full"
                          style={{ width: dot, height: dot, ...(taken[i].has(r.id) ? { backgroundColor: shade.edge } : { boxShadow: `inset 0 0 0 1.5px ${shade.edge}` }) }}
                        />
                      ))}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div ref={footRef} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 pt-2 text-[0.9375rem] text-muted">
          <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 upright:hidden" aria-label="What the dots mean">
            <li className="flex items-center gap-2"><span className="size-3 rounded-full bg-muted" aria-hidden="true" /> Room taken</li>
            <li className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--muted)' }} aria-hidden="true" /> Room free</li>
            {floors.map(({ floor, shade }) => (
              <li key={floor} className="flex items-center gap-2">
                <span className="size-3 rounded-full" style={{ backgroundColor: shade.edge }} aria-hidden="true" /> {FLOOR_NAME[floor] ?? `Floor ${floor}`}
              </li>
            ))}
          </ul>
          <p><span className="font-semibold text-ink">{nightsBooked}</span> of {nightsPossible} nights booked</p>
        </div>
      </div>
      </div>
    </div>
  );
}

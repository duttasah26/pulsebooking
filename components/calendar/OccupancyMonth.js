import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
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
    The strip on top: this month and the ones either side. Tap one to go there; the arrows or a swipe sideways on the
    calendar move one month. Today has a thick green ring. Tap a day to open it in the Day tab, which lists who is in.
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
  const fullest = counts.indexOf(Math.max(...counts));
  const quietest = counts.indexOf(Math.min(...counts));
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
  const hold = useHoldStep(); // hold an arrow or a month to keep moving that way

  const months = [-2, -1, 0, 1, 2].map((n) => addMonths(first, n));
  const lead = weekdayIndex(first);

  // The whole month fits on the screen without scrolling: the rows share the height left below the weekday names (less the
  // legend), and the dots and text get smaller or larger to suit the room each cell has.
  const rows = Math.ceil((lead + days.length) / 7);
  const gridRef = useRef(null);
  const [cellH, setCellH] = useState(null);
  useEffect(() => {
    const measure = () => {
      const el = gridRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const upright = window.innerWidth < 768 && window.innerHeight > 500; // an upright phone shows counts, not dots, and no legend
      const legend = upright ? 16 : window.innerWidth < 640 ? 88 : 64; // the legend under the grid, and the padding
      const tabbar = document.querySelector('[data-tabbar]')?.offsetHeight ?? 0; // the phone tab bar (0 where it is hidden)
      const left = window.innerHeight - top - legend - tabbar - (tabbar ? 24 : 12); // 24: New Booking stands above the tab bar
      setCellH(Math.max(44, Math.floor((left - (rows - 1) * 8) / rows)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [rows, onDate]);
  // Three densities, by how tall a cell is.
  const tight = cellH !== null && cellH < 52; // 8px dots need about 52px: the day number, three rows of dots and the padding
  const roomy = cellH === null || cellH >= 100;
  const gapX = tight ? 1.5 : roomy ? 8 : 5;
  const gapY = tight ? 2 : roomy ? 8 : 3;
  // The dots are sized to what is left in the cell (its height less the padding, the day number line, the gap under it and the gaps
  // between the three rows, shared by the three rows of dots), so the last row is never cut off.
  const dot = roomy ? 12 : Math.max(4, Math.min(10, Math.floor(((cellH ?? 62) - (tight ? 6 : 14) - (tight ? 16 : 18) - 2 - 1 - 2 * gapY) / 3)));

  return (
    <div className="space-y-4">
      {onDate && (
        <nav aria-label="Months" className="flex items-stretch gap-2">
          <button type="button" className="btn btn-quiet btn-icon h-auto shrink-0 self-stretch" aria-label="Month before" {...hold('prev', () => onDate(addMonths(first, -1)))}>
            <CaretLeft className="ico-left" size={22} aria-hidden="true" />
          </button>
          <div className="-m-1 min-w-0 flex-1 overflow-hidden p-1">
          <ol ref={stripRef} className="grid grid-cols-5 gap-1">
            {months.map((m, i) => {
              const sel = m === first;
              return (
                <li key={i}>
                  <button
                    type="button"
                    {...hold(`month-${i}`, () => onDate(addMonths(first, Math.sign(i - 2))), () => onDate(m))}
                    aria-current={sel ? 'date' : undefined}
                    className={`flex min-h-11 w-full select-none flex-col items-center justify-center rounded-lg border-2 px-0.5 leading-tight transition-colors duration-150 ${sel ? 'border-ink bg-surface font-semibold' : 'border-transparent hover:bg-surface-2'}`}
                  >
                    <span className={`text-base ${m === monthStart(todayStr) ? 'font-semibold text-accent-text' : ''}`}>{fmtMonthShort(m).replace('Sept', 'Sep')}</span>
                    <span className="font-mono text-sm text-muted">{m.slice(0, 4)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          </div>
          <button type="button" className="btn btn-quiet btn-icon h-auto shrink-0 self-stretch" aria-label="Month after" {...hold('next', () => onDate(addMonths(first, 1)))}>
            <CaretRight className="ico-right" size={22} aria-hidden="true" />
          </button>
        </nav>
      )}

      <div ref={bodyRef} className="space-y-4">
        <p className="sr-only" role="status" aria-live="polite">{fmtMonth(first)}</p>
      <p className="px-1 text-base">
        <span className="text-muted">
          <span className="font-semibold text-ink">{nightsBooked} {nightsBooked === 1 ? 'night' : 'nights'} booked</span> of {nightsPossible} possible. Fullest day {fmtDayMonth(days[fullest])} ({counts[fullest]} of {total} rooms), quietest {fmtDayMonth(days[quietest])} ({counts[quietest]}).
        </span>
      </p>

      <div className="rounded-lg border border-line bg-surface p-3" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ touchAction: 'pan-y' }}>
        <div className="grid grid-cols-7 gap-2 pb-1 text-center text-sm text-muted">
          {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
        </div>
        <div ref={gridRef} className="grid grid-cols-7 gap-2" style={cellH ? { gridAutoRows: `${cellH}px` } : undefined}>
          {Array.from({ length: lead }, (_, i) => <span key={`pad-${i}`} />)}
          {days.map((d, i) => {
            const isToday = d === todayStr;
            return (
              <button
                key={d}
                type="button"
                style={{ '--i': i, ...(counts[i] > 0 && total > 0 ? { backgroundColor: `color-mix(in srgb, var(--ink) ${Math.round((counts[i] / total) * 12)}%, transparent)` } : null) }} // the fuller the day, the deeper the neutral tint (at most 12%, so the muted text on it stays readable), so a busy day stands out at a glance
                onClick={() => onPickDay(d)}
                aria-label={`${fmtDayMonth(d)}: ${counts[i]} of ${total} rooms taken, ${Math.max(0, total - counts[i])} free`}
                className={`cell cell-in @container flex min-h-0 flex-col items-start justify-between gap-0.5 overflow-hidden text-left ${tight ? 'p-1' : 'p-2'} ${isWeekend(d) ? 'bg-surface-2/60' : ''} ${isToday ? 'ring-2 ring-inset ring-accent' : 'hover:ring-1 hover:ring-inset hover:ring-line'}`}
              >
                <span className="flex w-full items-baseline gap-2">
                  <span className={`font-mono leading-none ${tight ? 'text-sm' : 'text-base sm:text-lg'} ${isToday ? 'font-semibold text-accent-text' : d < todayStr ? 'font-semibold text-muted' : 'font-semibold'}`}>{dayOfMonth(d)}</span>
                  <span className="hidden font-mono text-sm leading-none text-muted sm:inline upright:hidden">{counts[i]}/{total}</span>
                </span>
                {/* An upright phone has no room for readable dots: the count of rooms taken, large, instead. */}
                <span aria-hidden="true" className="hidden self-center whitespace-nowrap font-mono text-base font-bold leading-none upright:block">{counts[i]}<span className="text-[0.625rem] font-medium text-muted @max-[2.4rem]:hidden">/{total}</span></span>
                <span className="flex flex-col upright:hidden" style={{ gap: gapY }} aria-hidden="true">
                  {floors.map(({ floor, rooms: list, shade }) => (
                    <span key={floor} className="flex" style={{ gap: gapX }}>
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

        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 pt-3 text-[0.9375rem] text-muted upright:hidden" aria-label="What the dots mean">
          <li className="flex items-center gap-2"><span className="size-3 rounded-full bg-muted" aria-hidden="true" /> Room taken</li>
          <li className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--muted)' }} aria-hidden="true" /> Room free</li>
          {floors.map(({ floor, shade }) => (
            <li key={floor} className="flex items-center gap-2">
              <span className="size-3 rounded-full" style={{ backgroundColor: shade.edge }} aria-hidden="true" /> {FLOOR_NAME[floor] ?? `Floor ${floor}`}
            </li>
          ))}
        </ul>
      </div>
      </div>
    </div>
  );
}

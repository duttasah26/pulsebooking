import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { motion, useReducedMotion } from 'framer-motion';
import ShineCard from '../ShineCard';
import RollNumber from '../RollNumber';
import { CalendarBlank, CaretDown, X } from '@phosphor-icons/react';
import { addDays, daysInMonth, diffDays, fmtShort, monthStart, range, today } from '../../lib/dates';
import { useApi } from '../../lib/useApi';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useKeepInView } from '../../lib/useKeepInView';
import Sheet from '../Sheet';
import { useOverviewMeasures, useOverviewParts } from '../../lib/devicePrefs';
import { tabKeys } from '../../lib/tabKeys';
import BookingRow from '../bookings/BookingRow';
import BookingSheet from '../booking/BookingSheet';
import DateRangePicker from '../DateRangePicker';
import MeasureMenu from './MeasureMenu';
import { useToast } from '../Toast';
import { NeedGuestError, confirmHolds } from '../../lib/holds';

// The Overview page. Left: the day's figures (they also choose the list), the week overview with its chart and occupancy tiles.
// Right: the list behind the chosen figure, with filter pills. It reads its own data (a week back to 60 days ahead, the holds, this
// month). A booking in several rooms is one row with its rooms. A row opens the booking in a panel on this page, with an arrow to show it on the calendar. Cancelled bookings are left out.
const live = (list) => (Array.isArray(list) ? list : []).filter((b) => b.status !== 'cancelled');

function groupRows(list) {
  const map = new Map();
  for (const b of list) {
    const key = b.group_id ?? `b${b.id}`;
    const row = map.get(key) ?? { key, first: b, rooms: [], list: [] };
    row.rooms.push(b.room_number);
    row.list.push(b);
    map.set(key, row);
  }
  return [...map.values()].map((r) => ({ ...r, rooms: [...new Set(r.rooms)].sort() }));
}

// A placeholder the size of a piece of text, drawn inline so the line keeps the height its text would have.
function Sk({ className = 'h-4 w-16' }) {
  return <span aria-hidden="true" className={`skeleton inline-block rounded-md align-middle ${className}`} />;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What a figure counts: the bookings (one row each), the guests in them (adults and children), or the rooms they hold.
const guestsIn = (list) => list.reduce((n, b) => n + (b.adults ?? 0) + (b.children ?? 0), 0);
const count = (rows, measure) => (measure === 'guests' ? rows.reduce((n, r) => n + guestsIn(r.list), 0) : measure === 'rooms' ? rows.reduce((n, r) => n + r.rooms.length, 0) : rows.length);
const MEASURE_WORD = { guests: 'guest', bookings: 'booking', rooms: 'room' };
const MEASURE_NAME = { guests: 'Guests', bookings: 'Bookings', rooms: 'Rooms' };

function Card({ className = '', children, ...rest }) {
  return <section {...rest} className={`rounded-xl border border-line bg-surface ${className}`}>{children}</section>;
}

// A figure's colour means what it means everywhere: arriving is teal, leaving is brick, on hold is straw, and the two that are
// only counts (in the house, upcoming) stay ink. A chosen card takes its own family: a soft fill and a 2px ring that glides.
const TONES = {
  arriving: { text: 'text-ok-text', on: 'bg-ok-soft', ring: 'var(--ok)', dots: 'text-ok-text!' },
  leaving: { text: 'text-danger', on: 'bg-danger-soft', ring: 'var(--danger)', dots: 'text-danger!' },
  hold: { text: 'text-hold-ink', on: 'bg-hold', ring: 'var(--hold-edge)', dots: 'text-hold-ink!' },
  calm: { text: 'text-ink', on: 'bg-surface-2', ring: 'var(--ink)', dots: 'text-ink!' },
};

// One of the figures: a title, the big number with what it counts beside it, and one supporting line. Choosing it fills the list.
// The three dots (their own button, beside the card) choose what the number counts. `wide` takes the full row (On hold, last).
function Figure({ title, value, name, tone, notes, active, onPick, measure, onMeasure, loading = false, wide = false, index, arrive }) {
  const t = TONES[tone];
  const still = useReducedMotion();
  const chosen = active && !loading;
  const rise = arrive ? 'row-in' : '';
  const at = { '--i': index };
  return (
    <div className={`relative ${wide ? 'col-span-2 xl:col-span-1' : ''} ${chosen ? 'z-10' : ''}`}>
      <ShineCard
        as={loading ? 'div' : 'button'}
        type={loading ? undefined : 'button'}
        aria-pressed={loading ? undefined : active}
        onClick={loading ? undefined : onPick}
        tilt={loading ? 0 : 4}
        className={`h-full w-full rounded-xl border p-3 text-left ${wide ? 'grid grid-cols-[minmax(0,1fr)_auto] content-center items-end gap-x-3 xl:flex xl:flex-col xl:items-stretch xl:justify-start' : 'flex flex-col'} ${chosen ? `border-transparent ${t.on}` : 'border-line bg-surface'}`}
      >
        {chosen && (
          <motion.span layoutId="figure-ring" aria-hidden="true" transition={still ? { duration: 0 } : { duration: 0.25, ease: [0.77, 0, 0.175, 1] }} className="pointer-events-none absolute -inset-px" style={{ borderRadius: 16, boxShadow: `inset 0 0 0 2px ${t.ring}` }} />
        )}
        <span className={`flex h-5 items-center whitespace-nowrap pr-6 text-[0.9375rem] font-semibold leading-5 ${wide ? 'col-span-2' : ''}`}>{loading ? <Sk className="h-4 w-20" /> : title}</span>
        <span style={at} className={`mt-1 flex h-9 min-w-0 items-baseline gap-2 whitespace-nowrap ${t.text} ${rise}`}>
          {loading ? <Sk className="h-7 w-16" /> : <><span className={`t-figure ${t.text}`}><RollNumber value={value} /></span><span className="truncate text-[0.9375rem] font-medium">{name}</span></>}
        </span>
        <span style={at} className={`mt-1 flex min-h-5 flex-wrap items-center gap-x-3 text-[0.9375rem] leading-5 text-muted ${wide ? 'justify-end self-end xl:justify-start xl:self-auto' : ''} ${rise}`}>
          {loading ? <Sk className="h-4 w-24" /> : notes.map(([label, n]) => (
            <span key={label} className="whitespace-nowrap">{label} <span className="font-semibold tabular-nums text-ink"><RollNumber value={n} /></span></span>
          ))}
        </span>
      </ShineCard>
      {!loading && <MeasureMenu label={title} value={measure} onPick={onMeasure} className="absolute right-0 top-0" dots={chosen ? t.dots : 'text-muted'} />}
    </div>
  );
}

function Tile({ label, value, big = false, loading = false }) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-md px-2 text-center ${big ? 'min-h-28 bg-surface-2' : 'min-h-24 border border-line'} lg:min-h-0`}>
      <p className={`font-semibold tabular-nums leading-9 text-ink ${big ? 'text-4xl' : 'text-3xl'}`}>{loading ? <Sk className="h-7 w-16" /> : <RollNumber value={value} />}</p>
      <p className={`mt-1 text-[0.9375rem] leading-5 ${big ? 'font-semibold text-ink' : 'text-muted'}`}>{loading ? <Sk className="h-4 w-20" /> : label}</p>
    </div>
  );
}

// The chart before its data is in: the same frame, grid and bars' places as the real one, so nothing moves when the numbers arrive.
const SKELETON_BARS = [0.62, 0.3, 0.45, 0.8, 0.38, 0.55, 0.42];
// A phone draws it in a narrower box, so its words are not shrunk to half their size.
const chartBox = (narrow) => ({ W: narrow ? 340 : 520, H: 220, L: 30, R: 12, T: 18, B: 70 });
function ChartSkeleton({ narrow }) {
  const { W, H, L, R, T, B } = chartBox(narrow);
  const slot = (W - L - R) / SKELETON_BARS.length;
  const y = (f) => T + (H - T - B) * (1 - f);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="w-full max-w-xl overflow-visible lg:h-full lg:max-w-none">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={L} x2={W - R} y1={y(f)} y2={y(f)} stroke="var(--grid-line)" strokeWidth="1" strokeDasharray={f ? '3 4' : undefined} />)}
      <g className="skeleton-svg">
        {SKELETON_BARS.map((f, i) => <rect key={i} x={L + slot * i + slot / 2 - 14} y={y(f)} width="28" height={y(0) - y(f)} rx="2" style={{ fill: 'var(--surface-3)', animationDelay: `${i * 90}ms` }} />)}
      </g>
    </svg>
  );
}

// Arrivals as bars and departures as a line with its numbers boxed on the points, over a numbered axis, the days slanted underneath.
// The bars grow from the base once, the first time the chart has its numbers, 30ms apart.
let barsGrown = false;
function WeekChart({ days, unit, picked, onPick, narrow }) {
  const { W, H, L, R, T, B } = chartBox(narrow);
  const bars = useRef(null);
  useEffect(() => {
    if (barsGrown || !bars.current) return;
    barsGrown = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    [...bars.current.children].forEach((el, i) => el.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 250, delay: i * 30, fill: 'backwards', easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }));
  }, []);
  const top = Math.max(2, ...days.flatMap((d) => [d.arriving, d.leaving]));
  const step = top <= 5 ? 1 : Math.ceil(top / 5);
  const max = Math.ceil(top / step) * step;
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const slot = (W - L - R) / days.length;
  const x = (i) => L + slot * i + slot / 2;
  const y = (n) => T + (H - T - B) * (1 - n / max);
  const summary = days.map((d) => `${fmtShort(d.day)}: ${plural(d.arriving, unit)} arriving, ${plural(d.leaving, unit)} leaving`).join('. ');
  return (
    <svg key={days[0].day + unit} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Arrivals and departures. ${summary}. Choose a day to show it.`} className="animate-settle w-full max-w-xl overflow-visible text-[13px] lg:h-full lg:max-w-none lg:text-[11px]">
      {ticks.map((n) => (
        <g key={n}>
          <line x1={L} x2={W - R} y1={y(n)} y2={y(n)} stroke="var(--grid-line)" strokeWidth="1" strokeDasharray={n ? '3 4' : undefined} />
          <text x={L - 8} y={y(n) + 4} textAnchor="end" fill="var(--muted)">{n}</text>
        </g>
      ))}
      {days.map((d, i) => <rect key={`on-${d.day}`} x={x(i) - slot / 2 + 2} y={T - 6} width={slot - 4} height={H - T - 8} rx="6" style={{ fill: 'var(--surface-2)', opacity: d.day === picked ? 1 : 0, transition: 'opacity 200ms var(--ease-out)' }} />)}
      <g ref={bars}>
        {days.map((d, i) => (
          <rect key={d.day} x={x(i) - 14} y={y(d.arriving)} width="28" height={y(0) - y(d.arriving)} rx="2" style={{ fill: 'var(--ok)', transformBox: 'fill-box', transformOrigin: 'bottom', y: y(d.arriving), height: y(0) - y(d.arriving), transition: 'y 320ms var(--ease-out), height 320ms var(--ease-out)' }} />
        ))}
      </g>
      <polyline points={days.map((d, i) => `${x(i)},${y(d.leaving)}`).join(' ')} fill="none" stroke="var(--danger)" strokeWidth="2" />
      {days.map((d, i) => (
        <g key={d.day}>
          <rect x={x(i) - 9} y={y(d.leaving) - 9} width="18" height="18" rx="3" fill="var(--danger)" />
          <text x={x(i)} y={y(d.leaving) + 4} textAnchor="middle" fill="var(--surface)" fontWeight="600">{d.leaving}</text>
          <text transform={`translate(${x(i) + 4} ${H - B + 14}) rotate(-45)`} textAnchor="end" fill="var(--ink)" style={{ opacity: d.day === picked ? 1 : 0.65, transition: 'opacity 200ms var(--ease-out)' }}>{fmtShort(d.day)}</text>
        </g>
      ))}
      {days.map((d, i) => (
        <rect
          key={`hit-${d.day}`}
          role="button"
          tabIndex={0}
          aria-label={`Show ${fmtShort(d.day)}`}
          aria-pressed={d.day === picked}
          x={x(i) - slot / 2}
          y={T - 6}
          width={slot}
          height={H - T + 6}
          fill="var(--ink)"
          fillOpacity="0"
          className="cursor-pointer outline-none hover:[fill-opacity:0.06] focus-visible:[fill-opacity:0.1]"
          onClick={() => onPick(d.day)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(d.day); } }}
        />
      ))}
    </svg>
  );
}

// The day tab and the calendar under it: the same month picker as the calendar's Go to (with a line to type "next fri", "dec 1"), for one day.
function DayPicker({ day, today: t, onPick, loading = false }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const panel = useRef(null);
  useKeepInView(panel, open);
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => !box.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={loading}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-tap min-w-[11.5rem] items-center justify-between gap-2 whitespace-nowrap rounded-t-xl bg-canvas px-4 text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 lg:h-10"
      >
        <span className="sr-only">Day: </span>
        {loading ? <Sk className="h-4 w-32" /> : <span className={day === t ? 'today-stamp -ml-2 px-2 py-0.5' : ''}>{day === t ? `Today, ${fmtShort(day)}` : fmtShort(day)}</span>}
        {!loading && <CaretDown size={16} weight="bold" aria-hidden="true" className="text-muted" />}
      </button>
      {open && (
        <div ref={panel} role="dialog" aria-label="Choose the day" className="popover-in absolute left-0 top-full z-40 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-3 shadow-lg">
          <DateRangePicker single checkIn={day} checkOut={addDays(day, 1)} min={addDays(t, -7)} max={addDays(t, 59)} onChange={(a) => { onPick(a); setOpen(false); }} />
        </div>
      )}
    </div>
  );
}

function Pills({ label, items, value, onPick, className = '' }) {
  return (
    <div role="tablist" aria-label={label} onKeyDown={tabKeys} className={`flex flex-wrap gap-2 ${className}`}>
      {items.map(([key, text]) => (
        <button
          key={key}
          role="tab"
          type="button"
          aria-selected={value === key}
          tabIndex={value === key ? 0 : -1}
          onClick={() => onPick(key)}
          className={`min-h-tap shrink-0 rounded-full px-3 text-[0.9375rem] lg:min-h-9 ${value === key ? 'bg-bar font-semibold text-on-ink' : 'font-medium text-muted hover:bg-surface-2 hover:text-ink'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// Arrivals and departures can be narrowed by whether the guest has checked in (or out) yet.
const FILTERS = {
  arrivals: [['all', 'All'], ['waiting', 'Not checked in'], ['done', 'Checked in']],
  departures: [['all', 'All'], ['waiting', 'Still in'], ['done', 'Checked out']],
};
const isDone = (kind, status) => (kind === 'arrivals' ? status === 'checked_in' || status === 'checked_out' : status === 'checked_out');

let figuresArrived = false;

export default function OverviewPage() {
  const router = useRouter();
  const t = today();
  const [day, setDay] = useState(t);
  const d = day || t;
  const monthFrom = monthStart(d);
  const monthDays = daysInMonth(monthFrom);
  const monthTo = addDays(monthFrom, monthDays);
  // From a week back: the week chart can look back, and a guest who arrived before the day and leaves on it is in the lists too.
  const toast = useToast();
  const [sheet, setSheet] = useState(null);
  const soonApi = useApi(`/api/bookings?from=${addDays(t, -7)}&to=${addDays(t, 60)}&sort=check_in&dir=asc`);
  const holdsApi = useApi('/api/bookings?when=upcoming&status=on_hold&sort=check_in&dir=asc');
  const monthApi = useApi(`/api/bookings?from=${monthFrom}&to=${monthTo}`);
  const soon = soonApi.data;
  const holds = holdsApi.data;
  const month = monthApi.data;
  const reload = () => { soonApi.reload(); holdsApi.reload(); monthApi.reload(); };
  const meApi = useApi('/api/me');
  const me = (meApi.data?.name ?? '').split('@')[0];
  const rooms = useApi('/api/rooms').data ?? [];
  const roomCount = rooms.length;

  const pool = live(soon);
  const arrivals = groupRows(pool.filter((b) => b.check_in === d));
  const departures = groupRows(pool.filter((b) => b.check_out === d));
  const inHouseList = pool.filter((b) => b.check_in <= d && b.check_out > d);
  const inHouse = groupRows(inHouseList);
  const inUse = new Set(inHouseList.map((b) => b.room_id)).size;
  const holdRows = groupRows(live(holds));
  const upcoming = groupRows(pool.filter((b) => b.check_in > d));
  const adults = inHouseList.reduce((n, b) => n + (b.adults ?? 0), 0);
  const children = inHouseList.reduce((n, b) => n + (b.children ?? 0), 0);
  const nights = live(month).reduce((sum, b) => sum + Math.max(0, diffDays(b.check_in > monthFrom ? b.check_in : monthFrom, b.check_out < monthTo ? b.check_out : monthTo)), 0);
  const ready = Array.isArray(soon) && Array.isArray(month) && Array.isArray(holds) && meApi.data !== undefined && roomCount > 0;
  const pct = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '0%');
  // The figures' words rise in once, the first time their data arrives, not when coming back to the page.
  const [arrive] = useState(() => !figuresArrived);
  useEffect(() => { if (ready) figuresArrived = true; }, [ready]);
  const phone = useMediaQuery('(max-width: 767px)');

  const [measures, setMeasure] = useOverviewMeasures();
  const [ahead, setAhead] = useState(true);
  const week = range(ahead ? t : addDays(t, -7), 7).map((x) => ({
    day: x,
    arriving: count(groupRows(pool.filter((b) => b.check_in === x)), measures.week),
    leaving: count(groupRows(pool.filter((b) => b.check_out === x)), measures.week),
  }));

  const [parts] = useOverviewParts();
  const [kind, setKind] = useState('arrivals');
  const [filter, setFilter] = useState('all');
  const lists = {
    arrivals: { title: 'Arrivals', rows: arrivals, empty: 'Nobody arriving.' },
    departures: { title: 'Departures', rows: departures, empty: 'Nobody leaving.' },
    house: { title: 'In the house', rows: inHouse, empty: 'Nobody staying.' },
    upcoming: { title: 'Upcoming', rows: upcoming, empty: 'Nothing booked ahead.' },
    holds: { title: 'On hold', rows: holdRows, empty: 'No holds to confirm.' },
  };
  const list = lists[kind];
  const pills = FILTERS[kind];
  const shown = pills && filter !== 'all' ? list.rows.filter((r) => isDone(kind, r.first.status) === (filter === 'done')) : list.rows;
  const pick = (k) => { setKind(k); setFilter('all'); };
  // Below the desktop width there is no panel beside the figures: a figure opens its list in a sheet, so nobody has to
  // scroll to the foot of the page to find it.
  const narrow = useMediaQuery('(max-width: 1023px)');
  const [listOpen, setListOpen] = useState(false);
  const choose = (k) => { pick(k); if (narrow) setListOpen(true); };

  // The list's rows rise in once, when the data first arrives, never again on a filter or another figure.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(timer);
  }, [ready]);
  const still = settled ? '[&>li]:[animation:none]!' : '';
  const isOpen = (r) => Boolean(sheet) && r.list.some((b) => b.id === sheet.booking.id);
  const open = (b, members) => setSheet({ mode: 'edit', booking: b, group: members?.length > 1 ? members : undefined });
  const rows = shown.map((r, i) => (
    <BookingRow key={r.key} index={i} current={isOpen(r)} b={{ ...r.first, rooms: r.rooms, members: r.list.length > 1 ? r.list : undefined }} hidden={['contact', 'organization', 'status']} minimal onOpen={open} />
  ));

  // The same booking on the calendar: the address names the view, the days and the booking, and the calendar opens it.
  const showInCalendar = (b) => router.push({ pathname: '/', query: { view: 'timeline', date: addDays(b.check_in, -3), span: 21, open: b.id } });

  const label = d === t ? 'Today' : fmtShort(d);
  const summary = [
    arrivals.length ? plural(arrivals.length, 'arrival') : 'No arrivals',
    departures.length ? plural(departures.length, 'departure') : 'No departures',
  ].join(' · ');
  const first = me ? `${me[0].toUpperCase()}${me.slice(1)}` : '';

  // The list panel runs the full height of the page along its right edge; everything else sits in the column beside it.
  const panel = parts.cards !== false;
  return (
    <div className={`-mt-4 grid gap-x-6 md:-mb-4 ${panel ? 'lg:grid-cols-[minmax(0,1fr)_30rem]' : ''}`} aria-busy={!ready}>
      <div className="flex min-w-0 flex-col gap-4 pt-0 md:pb-4 lg:h-[calc(100dvh-3.5rem-1px)] lg:gap-4">
        <div className="-mx-4 flex flex-col gap-3 bg-surface px-4 pt-3 md:-mx-6 md:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-full text-lg font-semibold text-ink sm:size-14 sm:text-xl ${ready ? 'bg-surface-2' : 'skeleton'}`}>{ready ? first[0] ?? '·' : ''}</span>
          <div className="min-w-0">
            <h1 className="t-display sm:truncate">{ready ? (first ? `Hello again, ${first}` : 'Hello again') : (
              // On a phone the greeting with a name runs to two lines, so its outline does too.
              <>
                <span className="hidden sm:inline"><Sk className="h-8 w-72 max-w-full" /></span>
                <span className="sm:hidden"><Sk className="h-6 w-52 max-w-full" /><br /><Sk className="h-6 w-32" /></span>
              </>
            )}</h1>
            <p className="mt-1 flex items-center gap-2 text-[0.9375rem] text-muted">
              {ready ? <CalendarBlank size={16} weight="fill" aria-hidden="true" className="shrink-0" /> : <Sk className="size-4 rounded-full" />}
              {ready ? <span className="min-w-0 sm:truncate">{label}: {summary}</span> : <span aria-hidden="true"><span className="skeleton inline-block h-4 w-56 max-w-full rounded-md align-middle" /><span className="hidden max-[359px]:inline"><br /><span className="skeleton inline-block h-4 w-24 rounded-md align-middle" /></span></span>}
            </p>
          </div>
        </div>
          {/* The day, as a tab in the page's grey rising out of the white band and flowing into the grey below. It opens the same calendar as Go to on the Calendar, with a line to type the day in words. */}
          <div className="flex items-end gap-3">
            <DayPicker day={d} today={t} onPick={setDay} loading={!ready} />
            {/* Always there so the row never changes height or width; it only fades in once the day is not today. */}
            <button type="button" className={`btn btn-soft mb-1 transition-opacity ${d === t ? 'pointer-events-none opacity-0' : ''}`} tabIndex={d === t ? -1 : undefined} aria-hidden={d === t ? true : undefined} onClick={() => setDay(t)}>Today</button>
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-4 lg:flex-1">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-3 xl:grid-cols-5">
            <Figure index={0} arrive={arrive} loading={!ready} title="Arrivals" name={MEASURE_NAME[measures.arrivals].toLowerCase()} value={count(arrivals, measures.arrivals)} tone="arriving" active={kind === 'arrivals'} onPick={() => choose('arrivals')}
              measure={measures.arrivals} onMeasure={(m) => setMeasure({ ...measures, arrivals: m })}
              notes={[['Checked in', count(arrivals.filter((r) => isDone('arrivals', r.first.status)), measures.arrivals)]]} />
            <Figure index={1} arrive={arrive} loading={!ready} title="Departures" name={MEASURE_NAME[measures.departures].toLowerCase()} value={count(departures, measures.departures)} tone="leaving" active={kind === 'departures'} onPick={() => choose('departures')}
              measure={measures.departures} onMeasure={(m) => setMeasure({ ...measures, departures: m })}
              notes={[['Checked out', count(departures.filter((r) => isDone('departures', r.first.status)), measures.departures)]]} />
            <Figure index={2} arrive={arrive} loading={!ready} title="In the house" name={measures.house === 'rooms' ? 'rooms in use' : MEASURE_NAME[measures.house].toLowerCase()} value={count(inHouse, measures.house)} tone="calm" active={kind === 'house'} onPick={() => choose('house')}
              measure={measures.house} onMeasure={(m) => setMeasure({ ...measures, house: m })}
              notes={[['Adults', adults], ...(children ? [['Children', children]] : [])]} />
            <Figure index={3} arrive={arrive} loading={!ready} title="Upcoming" name={MEASURE_NAME[measures.upcoming].toLowerCase()} value={count(upcoming, measures.upcoming)} tone="calm" active={kind === 'upcoming'} onPick={() => choose('upcoming')}
              measure={measures.upcoming} onMeasure={(m) => setMeasure({ ...measures, upcoming: m })}
              notes={[['Next 7 days', count(upcoming.filter((r) => r.first.check_in < addDays(d, 8)), measures.upcoming)]]} />
            <Figure index={4} arrive={arrive} wide loading={!ready} title="On hold" name={measures.holds === 'bookings' ? 'holds' : MEASURE_NAME[measures.holds].toLowerCase()} value={count(holdRows, measures.holds)} tone="hold" active={kind === 'holds'} onPick={() => choose('holds')}
              measure={measures.holds} onMeasure={(m) => setMeasure({ ...measures, holds: m })}
              notes={[measures.holds === 'rooms' ? ['Holds', holdRows.length] : ['Rooms', count(holdRows, 'rooms')]]} />
          </div>

          {parts.week !== false && (
            <Card className="p-4 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col" aria-label="Week overview">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold">{ready ? 'Week overview' : <Sk className="h-4 w-32" />}</h2>
                {ready ? (
                  <div className="flex items-center gap-2">
                    <Pills label="Which week" value={ahead ? 'next' : 'past'} onPick={(k) => setAhead(k === 'next')} items={[['past', 'Last 7 days'], ['next', 'Next 7 days']]} />
                    <MeasureMenu label="Week overview" value={measures.week} onPick={(m) => setMeasure({ ...measures, week: m })} className="relative" />
                  </div>
                ) : (
                  <div aria-hidden="true" className="flex items-center gap-2"><span className="skeleton h-tap w-[6.5rem] rounded-full lg:h-9" /><span className="skeleton h-tap w-[6.5rem] rounded-full lg:h-9" /><span className="skeleton size-tap rounded-full lg:size-9" /></div>
                )}
              </div>
              <div className="mt-4 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] lg:min-h-0 lg:flex-1">
                <div className="flex min-h-0 min-w-0 flex-col">
                  {!ready ? (
                    <p className="mb-3 flex items-center text-[0.9375rem] font-semibold"><span><Sk className="h-4 w-72 max-w-full" /></span></p>
                  ) : (
                  <p className="mb-3 flex flex-wrap items-center gap-x-4 text-[0.9375rem] font-semibold text-muted">
                    Arrivals vs. Departures{measures.week !== 'bookings' && <span className="font-normal"> ({MEASURE_NAME[measures.week].toLowerCase()})</span>}
                    <span className="flex items-center gap-2 font-normal"><span className="size-2.5 rounded-sm" style={{ backgroundColor: 'var(--ok)' }} />Arrivals</span>
                    <span className="flex items-center gap-2 font-normal"><span className="h-0.5 w-3 bg-danger" />Departures</span>
                  </p>
                  )}
                  <div className="min-h-0 lg:flex-1">{ready ? <WeekChart narrow={phone} days={week} unit={MEASURE_WORD[measures.week]} picked={d} onPick={setDay} /> : <ChartSkeleton narrow={phone} />}</div>
                </div>
                <div className="flex min-h-0 flex-col">
                  <p className="mb-3 text-[0.9375rem] font-semibold text-muted">{ready ? 'Occupancy' : <Sk className="h-4 w-24" />}</p>
                  <div className="grid grid-cols-2 gap-3 lg:min-h-0 lg:flex-1 lg:grid-rows-3">
                    <Tile loading={!ready} big label="Today" value={pct(inUse, roomCount)} />
                    <Tile loading={!ready} big label="This month" value={pct(nights, roomCount * monthDays)} />
                    <Tile loading={!ready} label="Available rooms" value={roomCount - inUse} />
                    <Tile loading={!ready} label="Occupied rooms" value={inUse} />
                    <Tile loading={!ready} label="Adults" value={adults} />
                    <Tile loading={!ready} label="Children" value={children} />
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {listOpen && narrow && (
        <Sheet title={list.title} onClose={() => setListOpen(false)} locked={!!sheet}>
          {pills && <Pills label={`${list.title} filter`} items={pills} value={filter} onPick={setFilter} className="pb-3" />}
          {shown.length ? (
            <ul className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface ${still}`}>
              {rows}
            </ul>
          ) : (
            <p className="t-footnote rounded-lg border border-line bg-surface p-4">{list.empty}</p>
          )}
        </Sheet>
      )}

      {panel && (
        <aside aria-label={list.title} className="hidden -mx-4 border-t border-line bg-surface md:-mx-6 lg:block lg:ml-0 lg:-mr-6 lg:sticky lg:top-bar lg:h-[calc(100dvh-3.5rem)] lg:self-start lg:overflow-y-auto lg:border-l lg:border-t-0 lg:[scrollbar-gutter:stable]">
          <div className="flex min-h-bar items-center justify-between gap-2 px-4">
            <h2 className="text-base font-semibold">{ready ? list.title : <Sk className="h-4 w-24" />}</h2>
            {kind !== 'arrivals' && (
              <button type="button" className="btn btn-icon btn-quiet text-muted" aria-label="Back to arrivals" title="Back to arrivals" onClick={() => pick('arrivals')}>
                <X size={20} weight="bold" aria-hidden="true" />
              </button>
            )}
          </div>
          {pills && (ready
            ? <Pills label={`${list.title} filter`} items={pills} value={filter} onPick={setFilter} className="px-4 pb-3" />
            : <div aria-hidden="true" className="flex gap-2 px-4 pb-3"><span className="skeleton h-9 w-[3.25rem] rounded-full" /><span className="skeleton h-9 w-[8.25rem] rounded-full" /><span className="skeleton h-9 w-[6.75rem] rounded-full" /></div>)}
          <div role="tabpanel" className="border-t border-line">
            {!ready ? (
              <div aria-hidden="true" className="space-y-px">
                {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[4.5rem] w-full" style={{ animationDelay: `${i * 90}ms` }} />)}
              </div>
            ) : shown.length ? (
              <ul className={`divide-y divide-line ${still}`}>
                {rows}
              </ul>
            ) : (
              <p className="t-footnote p-4">{list.empty}</p>
            )}
          </div>
        </aside>
      )}

      {sheet && (
        <BookingSheet
          key={sheet.booking.id}
          {...sheet}
          rooms={rooms}
          onClose={() => setSheet(null)}
          onSaved={(message) => { reload(); if (message) toast({ message, duration: 3000, tone: 'done' }); }}
          onShowInCalendar={showInCalendar}
          onConfirm={async (b) => {
            setSheet(null);
            try {
              await confirmHolds([b]);
              toast({ message: 'Hold confirmed', duration: 3000, tone: 'done' });
              reload();
            } catch (err) {
              if (err instanceof NeedGuestError) {
                setSheet({ mode: 'edit', booking: b });
                toast({ message: err.message, important: true, tone: 'problem' });
              } else {
                toast({ message: err.message, tone: 'problem' });
              }
            }
          }}
        />
      )}
    </div>
  );
}

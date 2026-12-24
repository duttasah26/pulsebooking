import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import { useRouter } from 'next/router';
import Count from './Count';
import { CalendarBlank, CaretRight, ChatCircleDots, MagnifyingGlass, User, X } from '@phosphor-icons/react';
import { useApi, useDebounced } from '../lib/useApi';
import { addDays, diffDays, fmtShort, today } from '../lib/dates';
import { colorFor } from '../lib/colors';
import StatusBadge from './StatusBadge';
import RoomNumber from './RoomNumber';
import { useSettings } from './SettingsProvider';
import { useMediaQuery } from '../lib/useMediaQuery';
import { calendarPath, searchDates } from '../lib/searchDates';
import { OPEN_ASSISTANT } from './Assistant';

// One search box in the header, on the calendar page: type a guest, a company or a phone number and jump to their booking on the
// calendar or to their guest record. "/" or Ctrl+K puts the cursor here. The results are the first few bookings and guests; the
// arrow keys move through them, Enter opens the one marked (or the first), Escape clears the box and keeps the cursor in it.
// It follows the combobox pattern: focus stays in the box and aria-activedescendant names the marked result.
const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

export default function GlobalSearch() {
  const router = useRouter();
  const { settings } = useSettings();
  const [q, setQ] = useState('');
  const wide = useMediaQuery('(min-width: 768px)'); // a phone gets a short hint: the header has little room beside the logo
  const [open, setOpen] = useState(false);
  const [mark, setMark] = useState(-1); // the result the arrow keys are on
  const box = useRef(null);
  const input = useRef(null);
  const term = useDebounced(q.trim(), 200);
  const enough = term.length >= 2;
  const fresh = q.trim() === term; // false for a moment while typing: the results on show belong to the last pause
  const bookingsReq = useApi(enough ? `/api/bookings?when=all&q=${encodeURIComponent(term)}` : null);
  const bookings = bookingsReq.data;
  // Date words ("tomorrow", "this week", "fri"): rows that open the calendar on that day or run, and the stays that overlap the top one.
  const dates = enough ? searchDates(term) : [];
  const lead = dates[0];
  const overlapReq = useApi(lead ? `/api/bookings?from=${lead.from}&to=${addDays(lead.to, 1)}` : null);
  const guestsReq = useApi(enough ? `/api/guests?q=${encodeURIComponent(term)}` : null);
  const guests = guestsReq.data;
  // A booking in several rooms is one result with all its rooms, not one row per room. Stays that are on now or still to come list
  // first (soonest first), then past stays (latest first), the way the desk asks: who is here, who is coming.
  const todayStr = today();
  const hits = [...[...(Array.isArray(bookings) ? bookings : []), ...(lead && Array.isArray(overlapReq.data) ? overlapReq.data : [])].reduce((map, b) => {
    const key = b.group_id ?? `b${b.id}`;
    const hit = map.get(key) ?? { ...b, rooms: [] };
    hit.rooms.push(b.room_number);
    return map.set(key, hit);
  }, new Map()).values()];
  const current = hits.filter((b) => b.check_out >= todayStr).sort((a, b) => (a.check_in < b.check_in ? -1 : 1)).slice(0, 6);
  const past = hits.filter((b) => b.check_out < todayStr).sort((a, b) => (a.check_in < b.check_in ? 1 : -1)).slice(0, 4);
  const stays = [...current, ...past];
  const people = (Array.isArray(guests) ? guests : []).slice(0, 4);
  const nd = dates.length; // the date rows come first, so the stays and guests are numbered after them
  const total = nd + stays.length + people.length;
  const failed = enough && Boolean(bookingsReq.error || guestsReq.error); // said so, with a way to try again, never as "Nothing matches"
  const searching = enough && !failed && (bookingsReq.loading || guestsReq.loading || bookings === null || guests === null); // the answer is still on its way
  const showing = open && enough;

  useEffect(() => {
    const onKey = (e) => {
      if ((e.key === '/' && !typing(document.activeElement) && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    const away = (e) => !box.current?.contains(e.target) && !e.target.closest?.('[data-gs-panel]') && setOpen(false);
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', away);
    };
  }, []);
  useEffect(() => setMark(-1), [term]);

  const go = (path) => {
    setOpen(false);
    setQ('');
    input.current?.blur();
    router.push(path);
  };
  const toBookings = (text) => go(`/bookings?tab=all&q=${encodeURIComponent(text)}`);
  // A booking opens on the calendar: the timeline starts a few days before its check-in, and the booking opens in the side panel
  // (so its bar is lit on the grid).
  const toStay = (b) => go(`/?view=timeline&date=${addDays(b.check_in, -3)}&span=21&open=${b.id}`);
  const toGuest = (g) => go(`/guests?q=${encodeURIComponent(g.name)}`);
  const toDates = (d) => go(calendarPath(d));
  const choose = (i) => {
    if (i < nd) return toDates(dates[i]);
    if (i < nd + stays.length) return toStay(stays[i - nd]);
    return toGuest(people[i - nd - stays.length]);
  };
  const clear = () => {
    setQ('');
    input.current?.focus();
  };
  const retry = () => {
    bookingsReq.reload();
    guestsReq.reload();
    input.current?.focus();
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!total) return;
      e.preventDefault();
      setOpen(true);
      setMark((m) => (e.key === 'ArrowDown' ? (m + 1) % total : (m - 1 + total) % total));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (total) choose(mark >= 0 ? mark : 0);
      else if (q.trim()) toBookings(q.trim());
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQ('');
    }
  };
  const row = (on) => `row-in flex min-h-bar w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors duration-150 hover:bg-surface-2 ${on ? 'bg-surface-2' : ''}`;
  // The results are a panel of their own, as wide as a booking line needs, over a dimmed calendar; the box in the header stays put.
  const panel = 'animate-pop fixed inset-x-4 top-[calc(3.5rem+var(--app-top))] z-40 mx-auto flex max-h-[min(34rem,calc(100dvh-4.5rem-var(--app-top)))] max-w-[44rem] flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-lg';
  const heading = (text, first) => <p aria-hidden="true" className={`t-group px-2 pb-1 ${first ? 'pt-1' : 'pt-3'}`}>{text}</p>;
  // A booking as everywhere else: its colour and name with the status, then the rooms, dates, nights and guests with their icons.
  const stayRow = (b, i) => {
    const done = b.status === 'cancelled' || b.status === 'checked_out';
    const nights = diffDays(b.check_in, b.check_out);
    const rooms = [...new Set(b.rooms)].sort();
    const colour = colorFor(b, settings);
    const floors = Object.entries(rooms.reduce((acc, n) => ({ ...acc, [String(n)[0]]: (acc[String(n)[0]] ?? 0) + 1 }), {}));
    return (
      <button key={b.group_id ?? b.id} style={{ '--i': i }} id={`gs-opt-${i}`} type="button" role="option" aria-selected={mark === i} tabIndex={-1} className={row(mark === i)} onClick={() => toStay(b)}>
        <span aria-hidden="true" className="size-4 shrink-0 rounded-md" style={{ backgroundColor: colour.bg, boxShadow: `inset 0 0 0 1.5px ${colour.border}` }} />
        <span className={`min-w-0 flex-1 ${done ? 'text-ink/75' : ''}`}>
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="truncate text-[1.0625rem] font-semibold">{b.name || 'On hold'}</span>
            <StatusBadge status={b.status} />
          </span>
          <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] text-muted">
            <span className="flex flex-wrap items-center gap-1" title={`Rooms ${rooms.join(', ')}`}>
              {rooms.length > 1 ? (
                <>
                  <span className="font-semibold text-ink">{rooms.length} rooms</span>
                  {floors.map(([f, count]) => <RoomNumber key={f} number={count} shadeOf={`${f}01`} label="" />)}
                </>
              ) : (
                <RoomNumber number={rooms[0]} />
              )}
            </span>
            <span className="flex items-center gap-1">
              <CalendarBlank size={16} weight="fill" aria-hidden="true" className="shrink-0" />
              <span><span className="font-semibold text-ink">{fmtShort(b.check_in)}</span> to <span className="font-semibold text-ink">{fmtShort(b.check_out)}</span></span>
            </span>
            <span className="flex items-center gap-4">
              <Count kind="nights" n={nights} />
              {b.adults != null && (
                <Count kind="guests" n={b.adults + (b.children ?? 0)} />
              )}
            </span>
          </span>
        </span>
        <CaretRight size={18} aria-hidden="true" className="ico-right mx-2 shrink-0 text-muted" />
      </button>
    );
  };

  return (
    <div ref={box} className="relative mx-auto w-full max-w-md">
      <MagnifyingGlass size={18} aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-muted upright:hidden" />
      {/* An upright phone: the header has no logo beside the search, so the brand mark sits inside it, in a round search bar. */}
      <Image src="/icon.png" alt="" width={256} height={256} aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 hidden size-8 -translate-y-1/2 object-contain upright:block" />
      <input
        ref={input}
        type="search"
        name="global-search"
        role="combobox"
        aria-expanded={showing}
        aria-controls={showing ? 'global-search-results' : undefined}
        aria-haspopup="listbox"
        aria-autocomplete="list"
        aria-activedescendant={showing && mark >= 0 ? `gs-opt-${mark}` : undefined}
        aria-label="Search guests, bookings and dates"
        placeholder={wide ? 'Search guests and bookings' : 'Search Pulse'}
        autoComplete="off"
        spellCheck={false}
        className={`field pl-8 text-base [&::-webkit-search-cancel-button]:hidden upright:min-h-12 upright:rounded-full upright:pl-12 ${q ? 'pr-12' : 'pr-3 md:pr-12 upright:pr-12'}`}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {q && (
        <button type="button" aria-label="Clear search" className="absolute right-0 top-1/2 grid size-tap -translate-y-1/2 place-items-center rounded-md text-muted hover:bg-tint hover:text-ink upright:right-1 upright:rounded-full" onClick={clear}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
      {/* An upright phone: the assistant opens from the right end of the search box. While something is typed, clear takes its place. */}
      {!q && (
        <button type="button" aria-label="Ask the assistant" title="Ask about rooms and bookings" className="absolute right-1 top-1/2 hidden size-tap -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-tint hover:text-ink upright:grid" onClick={() => { setOpen(false); window.dispatchEvent(new Event(OPEN_ASSISTANT)); }}>
          <ChatCircleDots size={24} weight="fill" aria-hidden="true" />
        </button>
      )}
      {!q && <kbd aria-hidden="true" className="pointer-events-none absolute hidden md:block right-3 top-1/2 -translate-y-1/2 rounded border border-line px-1 font-mono text-sm leading-5 text-muted">/</kbd>}
      <p className="sr-only" role="status" aria-live="polite">{showing && fresh && !searching && !failed ? (total ? `${total} ${total === 1 ? 'result' : 'results'}` : 'No results') : ''}</p>
      {open && typeof document !== 'undefined' && createPortal(
        <>
      {open && (showing || q.trim().length === 1) && <div aria-hidden="true" className="fixed inset-x-0 bottom-0 top-[calc(3.25rem+var(--app-top))] z-30 bg-[rgb(var(--shadow-rgb)/0.2)]" />}
      {open && q.trim().length === 1 && (
        <div data-gs-panel className={`${panel} p-4 text-base text-muted`}>Type 2 or more letters.</div>
      )}
      {showing && (
        <div data-gs-panel className={panel}>
          {/* A wait long enough to notice (400ms) is shown; a quick answer never flashes it. */}
          {searching && total === 0 && (
            <p role="status" className="flex items-center gap-3 p-4 text-base text-muted [animation:fade-in_var(--dur-base)_var(--ease-out)_400ms_backwards]">
              <span aria-hidden="true" className="spinner size-4 shrink-0 rounded-full border-2 border-current border-t-transparent" /> Searching
            </p>
          )}
          {failed && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
              <p role="alert" className="text-base font-medium text-danger">Search did not load. Check the connection.</p>
              <button type="button" className="btn min-h-tap" onClick={retry}>Try Again</button>
            </div>
          )}
          {total === 0 && fresh && !searching && !failed && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="min-w-0 break-words text-base text-muted">Nothing matches “{term}”.</p>
              <button type="button" className="btn min-h-tap" onClick={clear}>Clear Search</button>
            </div>
          )}
          <div id="global-search-results" role="listbox" aria-label="Search results" className={`min-h-0 flex-1 overflow-y-auto transition-opacity duration-150 ${total ? 'p-2' : ''} ${fresh && !searching ? '' : 'opacity-50'}`}>
            {nd > 0 && (
              <div role="group" aria-label="Dates">
                {heading('Dates', true)}
                {dates.map((d, i) => (
                  <button key={d.key} style={{ '--i': i }} id={`gs-opt-${i}`} type="button" role="option" aria-selected={mark === i} tabIndex={-1} className={row(mark === i)} onClick={() => toDates(d)}>
                    <CalendarBlank size={18} weight="fill" aria-hidden="true" className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-base font-semibold">{d.label}</span>
                    <CaretRight size={18} aria-hidden="true" className="ico-right mx-2 shrink-0 text-muted" />
                  </button>
                ))}
              </div>
            )}
            {current.length > 0 && (
              <div role="group" aria-label="Staying and arriving">
                {heading('Staying and arriving', nd === 0)}
                {current.map((b, i) => stayRow(b, nd + i))}
              </div>
            )}
            {past.length > 0 && (
              <div role="group" aria-label="Past stays">
                {heading('Past stays', current.length === 0 && nd === 0)}
                {past.map((b, i) => stayRow(b, nd + current.length + i))}
              </div>
            )}
            {people.length > 0 && (
              <div role="group" aria-label="Guests">
                {heading('Guests', stays.length === 0 && nd === 0)}
                {people.map((g, j) => {
                  const i = nd + stays.length + j;
                  return (
                    <button key={g.id} style={{ '--i': i }} id={`gs-opt-${i}`} type="button" role="option" aria-selected={mark === i} tabIndex={-1} className={row(mark === i)} onClick={() => toGuest(g)}>
                      <User size={18} aria-hidden="true" className="shrink-0 text-muted" />
                      <span className="min-w-0 flex-1 truncate text-base font-semibold">{g.name}</span>
                      {g.organization && <span className="max-w-32 shrink-0 truncate text-[0.9375rem] text-muted md:max-w-48">{g.organization}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
        </>,
        document.body,
      )}
    </div>
  );
}

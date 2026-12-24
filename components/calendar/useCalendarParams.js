import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { CalendarDots, GridFour, Rows, Sun } from '@phosphor-icons/react';
import { daysInMonth, isDate, monthStart, today } from '../../lib/dates';
import { useFirstView } from '../../lib/devicePrefs';
import { forgetPlace, timelinePlace } from './timelinePlace';

// 'timeline' is the default and comes first: rooms down, dates across, showing the current month. 'month' flips it: rooms across, dates down.
export const VIEWS = [
  { key: 'timeline', label: 'Timeline', Icon: Rows },
  { key: 'month', label: 'Month', Icon: GridFour },
  { key: 'calendar', label: 'Occupancy', Icon: CalendarDots },
  { key: 'day', label: 'Day', Icon: Sun },
];
export const SPANS = [7, 14, 30]; // the quick choices; any length from 1 to MAX_SPAN days works (a custom range)
export const MAX_SPAN = 92;

// The last view, date, span and floors are also kept on this device. Coming back to the calendar with a bare address (from another
// page, or after a reload) picks up where the person left off; an address that names a view or date wins.
// Kept for this visit only (sessionStorage): opening the app fresh always starts on the current month.
const STORE = 'pulse.calendar';
const readStore = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE)) ?? {};
  } catch {
    return {};
  }
};

// A phone, upright or sideways, is for looking at what is happening now, so its Timeline opens on today when the app is opened or
// reloaded. After that the Timeline stays wherever it was scrolled to, on any screen, through other views and other pages
// (timelinePlace.js); only the Today button, or moving through the days, changes it.
// The Day view is always about today when it is come to: by its tab, from another page or on a reload. Only moving through the days
// there, or a day tapped in Occupancy, shows another.
const onPhone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 500px) and (max-width: 1023px)').matches;
// Was this address loaded by the browser (opened or reloaded), rather than reached from inside the app? Answered once.
let landed = null;
const justLanded = () => {
  landed ??= performance.getEntriesByType('navigation')[0]?.name === window.location.href;
  return landed;
};

// What a bare address stands for: what was kept from earlier in this visit, and on a phone, today.
const bareDefaults = () => {
  const saved = readStore();
  const next = {};
  if (VIEWS.some((v) => v.key === saved.view)) next.view = saved.view;
  if (Number.isInteger(saved.span) && saved.span >= 1 && saved.span <= MAX_SPAN) next.span = saved.span;
  if (typeof saved.floors === 'string' && saved.floors) next.floors = saved.floors;
  const date = dateFor(next.view, saved.date);
  if (date) next.date = date;
  if (next.view === 'timeline' && timelinePlace()) next.span = timelinePlace().span;
  return next;
};

// The day a view opens on when the address does not say: the Timeline where it was left, Day on today, the others on the date kept
// from this visit (a phone: today).
function dateFor(view, saved) {
  if (view === 'day') return today();
  if (view === 'timeline' && timelinePlace()) return timelinePlace().date;
  if (onPhone()) return today();
  return isDate(saved) ? saved : null;
}

// The view, date, span and floors live in the URL, so a view can be bookmarked or shared.
// floors is null for "every floor", otherwise a list of floor digits like ['1', '3'].
export function useCalendarParams() {
  const router = useRouter();
  // Until the router has read the address, it is read straight from the browser, so the first paint already knows what was asked for.
  const asked = router.isReady || typeof window === 'undefined' ? router.query : Object.fromEntries(new URLSearchParams(window.location.search));
  const bare = !asked.view && !asked.date && !asked.span && !asked.floors;
  // A bare address is read through its defaults from the first paint on, so no other date is ever drawn while the address catches up.
  // (The server has no device to ask; the page draws only its loading outline there.)
  // An address that names a view but no date (the menu's links) means the date kept from this visit, or today.
  const dateless = !bare && asked.view && !asked.date && typeof window !== 'undefined';
  const kept = dateless ? dateFor(asked.view, readStore().date) : null;
  const q = bare && typeof window !== 'undefined' ? { ...asked, ...bareDefaults() } : dateless ? { ...(asked.view === 'timeline' && timelinePlace() ? { span: timelinePlace().span } : {}), ...asked, date: kept ?? today() } : asked;
  // An old address opened or reloaded on a phone (the browser brings its tabs back as they were), or in Day, moves on to today.
  const [stale, setStale] = useState(() => {
    if (asked.open) forgetPlace(); // a link to one booking shows that booking, not the place left behind
    return (onPhone() || asked.view === 'day') && justLanded() && !asked.open && asked.view !== 'month' && asked.view !== 'calendar' && Boolean(asked.date) && asked.date !== today();
  });
  useEffect(() => {
    landed = false;
  }, []);
  useEffect(() => {
    if (!router.isReady || !(bare || stale)) return;
    const next = stale ? { date: today() } : bareDefaults();
    // A moment later, so the router has finished its own first update of the address (a hard reload otherwise undoes this).
    const timer = Object.keys(next).length ? setTimeout(() => router.replace({ pathname: '/', query: { ...router.query, ...next } }, undefined, { shallow: true }).then(() => setStale(false)), 50) : null;
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);
  // With nothing in the address, the calendar opens on the first view chosen in Settings for this device (Timeline unless changed), for the current month.
  const [firstView] = useFirstView();
  const view = VIEWS.some((v) => v.key === q.view) ? q.view : firstView;
  // With no date in the address the timeline opens on the first day of this month (Today still jumps to today). A phone opens
  // on today instead (see bareDefaults).
  const date = stale ? today() : isDate(q.date) ? q.date : view === 'timeline' ? monthStart(today()) : today();
  const spanParam = Number(q.span);
  const fallbackSpan = daysInMonth(isDate(q.date) ? monthStart(q.date) : monthStart(today())); // a whole month, not 14 days
  const span = Number.isInteger(spanParam) && spanParam >= 1 && spanParam <= MAX_SPAN ? spanParam : fallbackSpan;
  const floorsParam = typeof q.floors === 'string' && q.floors ? q.floors : '';
  const floors = floorsParam ? floorsParam.split(',') : null;

  // set({ date: '2026-10-12' }) changes just that part and keeps the rest.
  const set = useCallback(
    (patch) => {
      const next = { view, date, span, ...(floorsParam ? { floors: floorsParam } : {}), ...patch };
      if (!next.floors) delete next.floors;
      if (!patch.date && patch.view === 'day') next.date = today();
      if (next.view === 'timeline' && view !== 'timeline' && !patch.date) {
        const place = timelinePlace();
        if (place) Object.assign(next, { date: place.date, span: place.span });
        else if (onPhone()) next.date = today();
        else if (view === 'day') next.date = monthStart(today());
      }
      // "This month" on a phone: today, not the 1st.
      if (next.view === 'timeline' && onPhone() && patch.date === monthStart(today())) next.date = today();
      try {
        sessionStorage.setItem(STORE, JSON.stringify({ view: next.view, date: next.date, span: next.span, floors: next.floors ?? '' }));
      } catch {}
      router.replace({ pathname: '/', query: next }, undefined, { shallow: true });
    },
    [router, view, date, span, floorsParam],
  );

  return { view, date, span, floors, set };
}

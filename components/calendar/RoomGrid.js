import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, diffDays, fmtDayMonth, nightsLabel, today } from '../../lib/dates';
import { HEAD, LABEL, LOW_HEAD, MONTH_HEAD, barGeometry, cellSize, dayFraction, gridMinWidth, gridTemplate, placeAt } from './grid/gridLayout';
import { useSettings } from '../SettingsProvider';
import { colorFor } from '../../lib/colors';
import { useOccupancy } from './grid/useOccupancy';
import { useRowSize } from '../../lib/devicePrefs';
import { useGridSelection } from './grid/useGridSelection';
import { useMarquee } from './grid/useMarquee';
import { useBarResize } from './grid/useBarResize';
import TimelineNavigator from './grid/TimelineNavigator';
import { createScrollBus, useScrollPos } from './grid/useScrollPos';
import RoomNavigator, { NAV_WIDTH } from './grid/RoomNavigator';
import Presence from '../Presence';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import { DayHeader, DayLabel, GridCorner, RoomHead } from './grid/GridHeaders';
import GridCell from './grid/GridCell';
import BookingBar from './grid/BookingBar';
import GhostBar from './grid/GhostBar';
import BarHandles from './grid/BarHandles';
import { SelectionSummary, TouchBar } from './grid/SelectionOverlay';
import { useRubberBand } from '../../lib/useRubberBand';
import { stampIn } from './todayMotion';
import { keepPlace, placeOn } from './timelinePlace';

// The height of an iPhone's home bar at the bottom of the screen (0 on phones without one, and in desktop browsers). The
// calendar leaves this much room under it, so held sideways, above all when opened from the home screen, its last row is
// not under the bar.
function homeBar() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom)';
  document.body.appendChild(probe);
  const h = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  probe.remove();
  return h;
}

/*
  The room calendar. One grid, two layouts:
    orientation="rows": rooms down the side, days across (timeline)
    orientation="cols": days down the side, rooms across (the default month sheet)
  Selecting nights places a hold (see grid/useGridSelection.js). With the Mouse tool a drag draws a box that
  picks bookings (grid/useMarquee.js); picked / onPick hold the picked ids, and while any are picked a click toggles one. Bars run from the middle of the arrival day to the
  middle of the departure day (see grid/gridLayout.js). `zoom` scales the whole grid.
*/
export const MIN_WIDTH_SCALE = 0.5;
export const MAX_WIDTH_SCALE = 3;
const MAX_HEIGHT_SCALE = 6;
const MIN_ROW_PX = 20;
const PHONE_MIN_ROW_PX = 16; // a phone has the least height, so its rows go a little lower before the rooms scroll // every room fits in the window: rows shrink to this before the room bar has to scroll (text shrinks with them)
const MAX_ROW_PX = 240;

// The Timeline's columns for days this wide.
const dayColumns = (n, w) => ({ gridTemplateColumns: `${LABEL}px repeat(${n}, minmax(${w}px, 1fr))`, minWidth: `${LABEL + n * w}px` });

export default function RoomGrid({
  rooms, days, bookings, orientation, onCreate, onOpen, onDelete, onToggleRoom, activeIds, activeRoomIds, zoom = 1,
  holdEnabled = true, picked, onPick, onView, preview, visibleDays, onNeedMore, onShift, isBusy, pending, onPending, linkedFor, widthScale = 1, onWidthScale, homeKey, lead = 0, anchorDate, onNeedBack, onOpenGroup, tapToPick = false, touchUi = false, onZoom, pan = false, drawing = false, onRemoveDraft, extraReserve = 0, onBlank, spot = null, hideDone = false,
  phone = false, back = 0, viewStore, apiRef, expectRef, lineDay = null, onLineDay, peek = false,
}) {
  const rows = orientation === 'rows';
  const n = days.length;
  const start = days[0];
  const todayStr = today();
  // The thin day line: on today, or (with a mouse) on the day last clicked.
  const lineDate = lineDay ?? todayStr;
  const lineAt = days.indexOf(lineDate);
  const scrollRef = useRef(null);
  const gridRef = useRef(null);
  const canPick = !holdEnabled && !pan && Boolean(onBlank); // Open and Select: a date or a room number is a button that highlights its column or row
  const placing = holdEnabled; // pencil on: drag free nights to hold, drag a booking's end to stretch it
  // With the On Hold tool only holds can be moved or stretched. Other bookings are moved or stretched while picked (Select).
  // New Booking only draws nights for the new booking.
  const editBars = placing && !drawing && Boolean(onPending);
  const selecting = !placing && (Boolean(picked?.size) || tapToPick); // something is picked (or phones chose Select): a tap now picks or unpicks a booking
  // Picked bookings wear the same white end tabs as holds do in On Hold, so they can be stretched or moved without changing tool.
  const tabsOnPicked = selecting && !drawing && Boolean(onPending) && Boolean(picked?.size);
  const canEdit = (b) => b.id > 0 && ((editBars && b.status === 'on_hold') || (tabsOnPicked && Boolean(picked?.has(b.id))));

  // The grid is sized to the window so the page itself never needs to scroll: `avail` is the height from the top of the
  // grid down to the bottom of the screen (less room for the line under it). In the timeline the rows then share that
  // height (24 to 56px each), so every room of the chosen floors is in view; if even 24px rows do not fit, the grid
  // scrolls inside. A phone held sideways (the `short` variant in globals.css) has no bottom nav and a one-row toolbar,
  // so it keeps less in reserve and may go lower than the usual 240px minimum.
  const [avail, setAvail] = useState(null);
  const [small, setSmall] = useState(false); // a phone, upright or sideways
  const [low, setLow] = useState(false); // held sideways: the day header goes on one line
  const [boxW, setBoxW] = useState(0); // width of the scrolling box, so `visibleDays` days fill it exactly
  // The width alone is read before the first paint, so the days are never drawn at one width and then moved.
  useLayoutEffect(() => {
    if (scrollRef.current) setBoxW(scrollRef.current.clientWidth);
  }, [rows, rooms.length]);
  useEffect(() => {
    const measure = () => {
      const el = scrollRef.current;
      if (!el) return;
      const short = window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches;
      const navigator = rows && !touchUi ? 22 : 0; // the day width bar under the grid (not shown on touch screens)
      // Whatever sits under the grid (the mode banner, the bar with zoom, the picked-bookings strip) marks itself with
      // data-below-grid, so the grid leaves exactly that much room, plus the bottom nav on a phone and the page padding.
      const below = [...document.querySelectorAll('[data-below-grid]')].filter((n) => !n.closest('[data-leaving]')).reduce((total, n) => total + n.offsetHeight + 8, 0);
      const tabbar = document.querySelector('[data-tabbar]')?.offsetHeight ?? 0; // the phone tab bar, with the home bar on phones that have one (0 when hidden)
      const base = short ? 16 + homeBar() : window.innerWidth < 768 ? tabbar + 16 : 22; // short 16: the page padding and the gap under the grid. Phones: the tab bar and the 12px its raised button stands above it, and 4px to spare. 22: the page padding under the grid (8 on the calendar) and a little for the day bar being taller than counted, so the page itself does not scroll (measured: it overflowed by 5px at 16 and had 12px of slack at 28)
      const reserve = base + navigator + below; // the line under the grid, page padding, the status bar (phones: and the bottom nav)
      setBoxW(el.clientWidth);
      setSmall(short || window.innerWidth < 768);
      setLow(short);
      setAvail(Math.max(short ? 130 : window.innerWidth < 768 ? 180 : 240, Math.floor(window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - reserve)));
    };
    measure();
    // Once more on the next frame: the bar above may still be taking its shape, which moves the grid up without resizing the page.
    const again = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    if (scrollRef.current) ro.observe(scrollRef.current); // the room bar beside the grid changes its width as the rows grow
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(again);
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
    // (the picked-bookings strip coming or going changes what is free, without changing the page's height)
  }, [rows, rooms.length, touchUi, extraReserve, Boolean(picked?.size)]);

  const base = cellSize(rows);
  const baseH = base.cellH;
  // Timeline: `visibleDays` days share the box width (24px at the least); the days after them are reached by scrolling.
  // The day width slider under the grid scales that fit: 1 shows exactly `visibleDays`, more makes the days wider (fewer in view).
  // The fit is worked out at 100% zoom: zooming in then makes every cell bigger and fewer days fit, zooming out the reverse.
  // A phone keeps its days readable whatever length is chosen: about a week in view upright, two sideways, never under 40px (pinch changes it).
  const fitW = rows && visibleDays && boxW ? (phone ? Math.max(40, (boxW - LABEL) / (window.innerHeight <= 500 ? 14 : 8)) : (boxW - LABEL) / visibleDays) : 0;
  const cellW = fitW ? Math.max(24, fitW * (phone ? 1 : widthScale)) : base.cellW; // not rounded, so 30 days is exactly 30
  const inViewF = fitW ? (boxW / zoom - LABEL) / cellW : visibleDays; // days in view, exactly (the navigator bar needs the fraction)
  const inView = Math.max(1, Math.round(inViewF));
  // The navigator bar widens or narrows the days; `anchor` is the day that must stay at the left edge afterwards.
  const scrollBus = useRef(null);
  if (!scrollBus.current) scrollBus.current = createScrollBus(); // the navigator bars follow the scroll through this, not through state here
  const anchor = useRef(null);
  // While an end is dragged the new width goes straight to the grid's columns, and the choice is saved on release, so the
  // calendar is not drawn again on every frame. `live` is the width on screen now.
  const live = useRef({ cellW, scale: null, day: 0 });
  if (live.current.scale === null) live.current.cellW = cellW;
  const changeScale = (scale, day) => {
    const el = scrollRef.current;
    if (!el || !gridRef.current) return;
    const s = Math.min(MAX_WIDTH_SCALE, Math.max(MIN_WIDTH_SCALE, Math.round(scale * 100) / 100));
    const w = Math.max(24, fitW * s);
    live.current = { cellW: w, scale: s, day };
    Object.assign(gridRef.current.style, dayColumns(n, w)); // not a CSS variable: every cell would inherit it and be styled again
    if (topInner.current) topInner.current.style.width = `${(LABEL + n * w) * zoom}px`; // before the scroll, or it would be cut short and pull the grid back
    el.scrollLeft = day * w * zoom;
    scrollBus.current.emit({ left: el.scrollLeft, top: el.scrollTop, cellW: w });
  };
  const saveScale = () => {
    const { scale, day } = live.current;
    live.current.scale = null;
    if (scale === null || scale === widthScale) return;
    anchor.current = day;
    onWidthScale?.(scale);
  };
  // Timeline position, kept as "which day (counted from the first loaded day) is at the left edge". `lead` days before the
  // chosen start date are loaded too, so the past can be scrolled to; the start date itself is where the view opens.
  const dayPx = cellW * zoom;
  // Home is the start date at the left edge; `back` days before it on a phone opened on today, so today is not glued to the room
  // labels and stays already running show some of their length.
  const home = Math.max(0, lead - back);
  const [resume] = useState(() => (rows ? placeOn(anchorDate, visibleDays) : null)); // the day it was left on, from an earlier look at the Timeline
  const firstRef = useRef(resume === null ? home : Math.max(0, lead + resume));
  const prevLead = useRef(lead);
  // The docked booking panel lies over the right side of the timeline, so a day under it is not in view. When today would
  // not be clearly seen with `from` at the left edge, today goes to the second place instead.
  const clearOfPanel = (from) => {
    const el = scrollRef.current;
    const at = diffDays(start, todayStr);
    if (!el || phone || at < from || at >= n) return from;
    const dock = [...document.querySelectorAll('[data-scroll-body]')].find((d) => d.offsetWidth && getComputedStyle(d).position === 'absolute');
    const covered = dock?.offsetParent ? Math.max(0, el.getBoundingClientRect().right - (dock.offsetParent.getBoundingClientRect().right - dock.offsetWidth)) : 0;
    const spare = covered ? 1 : 0; // beside the panel, a day clear of its edge; at the grid's own edge, just the whole day
    return LABEL * zoom + (at - from + 1 + spare) * dayPx <= (boxW || el.clientWidth) - covered + 1 ? from : Math.max(from, at - 1);
  };
  // Where the timeline rests: home, or for "This month" (not asked for by a link) wherever today can be seen.
  const restDay = () => (peek ? clearOfPanel(home) : home);
  const rested = useRef(home); // the day going home last put at the left edge
  // Tell the toolbar which day is at the left (top) edge and where today is. Nothing here sets state of the grid's own.
  const report = () => {
    const el = scrollRef.current;
    if (!el || !viewStore) return;
    const at = diffDays(start, todayStr);
    if (rows) {
      const first = el.scrollLeft / (live.current.cellW * zoom); // read only: firstRef is the day to hold on to, set by going home and by scrolling
      const shown = (el.clientWidth / zoom - LABEL) / live.current.cellW;
      viewStore.set({
        // (resting a little past the 1st so today clears the booking panel is still "This month", title and all)
        shift: peek && Math.abs(first - rested.current) < 0.5 ? 0 : Math.floor(first + 0.05) - lead,
        side: at + 0.5 < first ? -1 : at + 0.5 > first + shown ? 1 : 0,
      });
    } else {
      const first = el.scrollTop / (cellH * zoom);
      const shown = (el.clientHeight / zoom - MONTH_HEAD) / cellH;
      viewStore.set({ shift: 0, side: at < 0 ? (todayStr < start ? -1 : 1) : at >= n ? 1 : at + 0.5 < first ? -1 : at + 0.5 > first + shown ? 1 : 0 });
    }
  };
  // A bar cut by the left edge (in Month, by the top) keeps its name readable: it starts at the visible edge in what is
  // left and ends in "…", and when hardly anything is left there is no text at all, never a tail. A sticky name cannot do
  // this: one as wide as its bar has nowhere to slide. Direct style writes, once per frame, after all the reads.
  // Where every bar is gets measured once and kept until something is redrawn or resized (`places`), and only a name that changes is written.
  const nameFrame = useRef(0);
  const places = useRef(null);
  const fitNames = () => {
    if (nameFrame.current) return;
    nameFrame.current = requestAnimationFrame(() => {
      nameFrame.current = 0;
      const el = scrollRef.current;
      if (!el || !gridRef.current) return;
      const edge = rows ? el.scrollLeft / zoom + LABEL + 4 : el.scrollTop / zoom + MONTH_HEAD + 4;
      const writes = [];
      places.current ??= [...gridRef.current.querySelectorAll('[data-bid]')].map((bar) => {
        const name = bar.querySelector('[data-name]');
        return { bar, name, start: rows ? bar.offsetLeft : bar.offsetTop, size: rows ? bar.offsetWidth : bar.offsetHeight, line: rows || !name ? 16 : parseFloat(getComputedStyle(name).lineHeight) || 16, was: '' };
      });
      for (const place of places.current) {
        const { bar, start, size, line } = place;
        if (!place.name?.isConnected) { place.name = bar.querySelector('[data-name]'); place.was = ''; } // a bar that changed size may have drawn its name anew
        const name = place.name;
        if (!name) continue;
        const cut = edge - 4 > start;
        const left = start + size - edge; // how much of the bar is in view
        // Cut: the icons and room chip before the name go (they would show as halves); in a short rest the remove button goes too.
        const margin = cut ? Math.max(0, Math.round(edge - start - (rows ? 8 : 4))) : 0;
        // Month: only as many lines as fit what is in view, so the last one ends in "…" instead of being sliced.
        const lines = rows ? 0 : Math.min(6, Math.max(1, Math.floor((size - margin - 8) / line)));
        const now = left < 0 ? 'out' : `${margin} ${cut} ${left < 28} ${left < 72} ${lines}`; // a bar gone past the edge needs no more writing
        if (place.was === now) continue;
        place.was = now;
        writes.push([bar, name, margin, cut, cut && left < 28, cut && left < 72, lines]);
      }
      for (const [bar, name, margin, cut, gone, tight, lines] of writes) {
        bar.toggleAttribute('data-cut', cut);
        bar.toggleAttribute('data-tight', tight);
        const px = margin ? `${margin}px` : '';
        const side = rows ? 'marginLeft' : 'marginTop';
        if (name.style[side] !== px) name.style[side] = px;
        name.style[rows ? 'marginTop' : 'marginLeft'] = '';
        name.style.visibility = gone ? 'hidden' : '';
        name.style.webkitLineClamp = lines ? String(lines) : '';
      }
    });
  };
  useEffect(() => () => { cancelAnimationFrame(nameFrame.current); nameFrame.current = 0; }, []);
  const keep = () => rows && keepPlace({ date: anchorDate, span: visibleDays, day: firstRef.current - lead });
  const goHome = (day = null) => {
    const el = scrollRef.current;
    if (!el) return;
    if (rows) {
      rested.current = restDay();
      firstRef.current = day ?? rested.current;
      keep();
      el.scrollLeft = firstRef.current * dayPx;
    } else {
      // the month sheet opens with yesterday at the top when the month shown holds today, so today is in view
      const at = diffDays(start, todayStr);
      el.scrollTop = at >= 0 && at < n ? Math.max(0, at - 1) * cellH * zoom : 0;
    }
    report();
    fitNames();
  };
  // The Today button: glide to today if it is among the loaded days (true), else the page moves the dates (false).
  if (apiRef) {
    apiRef.current = () => {
      const el = scrollRef.current;
      const at = diffDays(start, todayStr);
      if (!el || at < 0 || at >= n) return false;
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (rows) {
        rested.current = phone ? Math.max(0, at - 1) : at < home ? at : clearOfPanel(home);
        el.scrollTo({ left: rested.current * dayPx, behavior });
      }
      else el.scrollTo({ top: Math.max(0, at - 1) * cellH * zoom, behavior });
      return true;
    };
  }
  // Back to the default: the chosen number of days fill the screen, from the start date.
  const resetNav = () => {
    if (heightScale !== 1) {
      rowAnchor.current = 0;
      setHeightScale(1);
    }
    if (widthScale !== 1) {
      anchor.current = home;
      onWidthScale?.(1);
    } else goHome();
  };
  // When the day width changes (the navigator bar, the window size, the first measurement), keep the same day at the left edge.
  useLayoutEffect(() => {
    if (!rows || !scrollRef.current) return;
    // Still resting where going home put it: work the resting day out again for the new day width.
    if (anchor.current == null && peek && Math.abs(firstRef.current - rested.current) < 0.5) rested.current = firstRef.current = restDay();
    const day = anchor.current !== null ? anchor.current : firstRef.current;
    anchor.current = null;
    firstRef.current = day;
    scrollRef.current.scrollLeft = day * dayPx;
    follow(scrollRef, topBar)();
  }, [dayPx]); // eslint-disable-line react-hooks/exhaustive-deps
  // More past days were loaded in front: keep looking at the same day.
  useLayoutEffect(() => {
    const added = lead - prevLead.current;
    prevLead.current = lead;
    if (!rows || added <= 0 || !scrollRef.current) return;
    firstRef.current += added;
    scrollRef.current.scrollLeft = firstRef.current * dayPx;
  }, [lead]); // eslint-disable-line react-hooks/exhaustive-deps
  // Row height: by default every room fits the window; the room bar beside the grid makes the rows taller (`heightScale`),
  // and the rooms then scroll. `rowAnchor` is the room that must stay at the top afterwards.
  const [heightScale, setHeightScale] = useState(1);
  const rowAnchor = useRef(null);
  const topRowRef = useRef(0);
  const [rowSize] = useRowSize();
  const roomy = rowSize === 'roomy'; // Settings: rows at least 40px tall, with larger names, even if the rooms then scroll
  const minRow = roomy ? 40 : low ? PHONE_MIN_ROW_PX - 1 : small ? PHONE_MIN_ROW_PX : MIN_ROW_PX;
  const head = rows && low ? LOW_HEAD : HEAD;
  const fitRow = rows && avail ? Math.min(160, Math.max(minRow, Math.floor((avail / Math.min(1, zoom) - head - (small ? 2 : 0)) / rooms.length))) : baseH;
  const cellH = rows && avail ? Math.min(MAX_ROW_PX, Math.max(minRow, Math.round(fitRow * heightScale))) : baseH;
  const rowPx = cellH * zoom;
  // Rows are whole pixels, so up to a row's worth of height can be left over under the last room. Rather than stretch the rows (the
  // calendar would change size), the window ends where the last room ends. If the rooms do not fit, or fill takes the rest, it is `avail`.
  const fillRows = Boolean(rows && avail && (head + rooms.length * cellH) * zoom < avail - 2 - rooms.length);
  const winH = rows && avail && !fillRows ? Math.min(avail, Math.ceil((head + rooms.length * cellH) * zoom) + 2) : avail;
  const boxH = Math.max(0, (avail ?? 0) - 2); // the scrolling box, less its border
  const rowsInView = rows && avail ? (boxH / zoom - head) / cellH : rooms.length; // rooms in view, exactly
  const changeRowView = (view, anchorRow) => {
    rowAnchor.current = anchorRow;
    const target = (boxH / zoom - head) / view; // the row height that shows `view` rooms
    setHeightScale(Math.min(MAX_HEIGHT_SCALE, Math.max(1, Math.round((target / fitRow) * 100) / 100)));
  };
  // When the row height changes, keep the same room at the top.
  useLayoutEffect(() => {
    if (!rows || !scrollRef.current) return;
    const room = rowAnchor.current !== null ? rowAnchor.current : topRowRef.current;
    rowAnchor.current = null;
    topRowRef.current = room;
    scrollRef.current.scrollTop = room * rowPx;
  }, [rowPx]); // eslint-disable-line react-hooks/exhaustive-deps
  const navW = rows && !touchUi && avail && rooms.length > 1 ? NAV_WIDTH : 0;
  const place = (r, i, len) => placeAt(rows, r, i, len);

  const { settings } = useSettings();
  // Bars start and end at the booking's own times, or the default check-in and check-out times when it has none.
  const defaultIn = dayFraction(settings.checkInTime, 0.5);
  const defaultOut = dayFraction(settings.checkOutTime, 0.5);
  // Changes made with the pencil show on the bars at once: the drag in progress, then `pending` (changes waiting for
  // Save, which lives in the booking details, not here). linkedFor(b) lists the bookings that move together with b.
  // The keyboard way to move or stretch picked bookings, one day at a time (the tabs and dragging need a pointer):
  //   Alt + Left / Right: move them     Alt + Shift + Left / Right: change check-out     Alt + Ctrl + Left / Right: change check-in
  // The change waits for Save like a dragged one. What happened (or why not) is said in a live region for screen readers.
  const [announce, setAnnounce] = useState('');
  const nudge = (edge, step) => {
    const seen = new Map();
    for (const b of drawn) {
      if (!picked?.has(b.id) || b.id <= 0 || b.status === 'cancelled') continue;
      seen.set(b.id, b);
      for (const o of linkedFor?.(b) ?? []) if (o.id > 0) seen.set(o.id, drawn.find((x) => x.id === o.id) ?? o);
    }
    const items = [];
    for (const b of seen.values()) {
      let checkIn = b.check_in;
      let checkOut = b.check_out;
      if (edge === 'move') { checkIn = addDays(checkIn, step); checkOut = addDays(checkOut, step); }
      else if (edge === 'end') checkOut = addDays(checkOut, step);
      else checkIn = addDays(checkIn, step);
      if (checkOut <= checkIn) return setAnnounce('A stay needs at least one night.');
      for (let d = checkIn; d < checkOut; d = addDays(d, 1)) {
        if (isBusy(b.room_id, d, b.id)) return setAnnounce(`Room ${b.room_number} is taken on ${fmtDayMonth(d)}.`);
      }
      items.push({ original: bookings.find((x) => x.id === b.id) ?? b, checkIn, checkOut, roomId: b.room_id });
    }
    if (!items.length) return;
    onPending(items);
    setAnnounce(`Changed, not saved yet: ${items.length === 1 ? items[0].original.name : `${items.length} bookings`}, ${fmtDayMonth(items[0].checkIn)} to ${fmtDayMonth(items[0].checkOut)}. Press Save in the details to keep it.`);
  };
  const onGridKey = (e) => {
    if (!tabsOnPicked || !e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    nudge(e.shiftKey ? 'end' : e.ctrlKey ? 'start' : 'move', e.key === 'ArrowRight' ? 1 : -1);
  };

  const resize = useBarResize({ head: rows && low ? LOW_HEAD : HEAD, enabled: editBars || tabsOnPicked, rows, days, rooms, gridRef, zoom, isBusy, linkedFor, onResize: onPending });
  const changes = resize.drag?.items ?? pending?.items ?? null;
  const drawn = useMemo(() => {
    if (!changes) return bookings;
    const byId = new Map(changes.map((c) => [c.original.id, c]));
    return bookings.map((b) => {
      const c = byId.get(b.id);
      if (!c) return b;
      const room = rooms.find((r) => r.id === c.roomId);
      return { ...b, check_in: c.checkIn, check_out: c.checkOut, nights: diffDays(c.checkIn, c.checkOut), room_id: c.roomId, room_number: room?.number ?? b.room_number };
    });
  }, [bookings, rooms, changes]);
  // While New Booking is on, the stays already drawn count as taken, so a second stay can never be drawn over the first.
  const withDraft = useMemo(
    () => (drawing && preview?.stays
      ? [...drawn, ...preview.stays.flatMap((s) => s.roomIds.map((id) => ({ id: 0, room_id: id, check_in: s.checkIn, check_out: s.checkOut, status: 'on_hold' })))]
      : drawn),
    [drawn, drawing, preview],
  );
  const { roomIndex, occupancy } = useOccupancy(rooms, withDraft, days);

  // The mouse wheel scrolls the calendar gently. One click of the wheel moves the calendar a little (about a third of the usual
  // distance), so it is easy to stop where you want. In the Timeline the days run across, so the wheel moves along the days (unless the
  // rooms themselves scroll); in the Month view the days run down, so it moves down them. A trackpad, Shift, a sideways wheel and
  // Ctrl (zoom) are left to the browser.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const PACE = 0.35;
    const onWheel = (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.deltaX) return;
      if (e.deltaMode === 0 && Math.abs(e.deltaY) < 50) return; // a trackpad glide, not a click of a wheel
      const dy = (e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY) * PACE;
      if (rows) {
        if (el.scrollHeight > el.clientHeight + 2) return; // the rooms scroll too: leave the wheel to them
        const room = el.scrollWidth - el.clientWidth - 1;
        if ((dy < 0 && el.scrollLeft <= 0) || (dy > 0 && el.scrollLeft >= room)) return; // at the end: the page may scroll
        e.preventDefault();
        el.scrollLeft += dy;
      } else {
        const room = el.scrollHeight - el.clientHeight - 1;
        if ((dy < 0 && el.scrollTop <= 0) || (dy > 0 && el.scrollTop >= room)) return;
        e.preventDefault();
        el.scrollTop += dy;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [rows]);
  const selection = useGridSelection({ rooms, days, occupancy, onCreate });
  const { sel, summary, isFree, selected, cornerR, cornerI, roomCount, nightCount } = selection;
  const cellAct = useRef(null); // what pressing a cell does now (GridCell reads it when pressed, so new functions never redraw the cells)
  cellAct.current = { down: selection.onPointerDown, click: selection.onClick, blank: onBlank };
  // Past either end the grid gives a little and springs back (both directions), for a finger only.
  useRubberBand(scrollRef, { axis: touchUi ? 'both' : null, target: gridRef });
  // Timeline: every room is always shown (the page scrolls down), and only the dates scroll sideways. Its scrollbar sits
  // above the date header, kept in step with the grid, so it is always in reach.
  const topBar = useRef(null);
  const topInner = useRef(null);
  useEffect(() => {
    if (!rows) return;
    const el = scrollRef.current;
    const measure = () => {
      if (topInner.current) topInner.current.style.width = `${el.scrollWidth}px`;
      follow(scrollRef, topBar)();
      places.current = null; // the days changed width, so every bar moved
      fitNames();
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(el.firstElementChild);
    measure();
    return () => ro.disconnect();
  }, [rows, n, rooms.length, zoom]);
  // Near the right end of the loaded days, ask for another screen's worth (once per length, so a fast scroll asks once).
  const asked = useRef(0);
  const askedBack = useRef(0);
  const onTimelineScroll = (e) => {
    const el = e.currentTarget;
    const { scrollLeft: left, scrollTop: top, clientWidth: seen, scrollWidth: all } = el; // everything read first, then written
    follow(scrollRef, topBar)();
    scrollBus.current.emit({ left, top, cellW: live.current.cellW });
    topRowRef.current = top / rowPx;
    firstRef.current = left / (live.current.cellW * zoom);
    keep();
    report(); // the heading and the Today button follow
    fitNames();
    if (onNeedBack && askedBack.current !== n && left < seen) {
      askedBack.current = n;
      onNeedBack();
    }
    if (onNeedMore && asked.current !== n && left + seen > all - seen) {
      asked.current = n;
      onNeedMore();
    }
  };
  // A new start date or length, the Today button, or picking a length: back to the start date at the left edge. The first time, a
  // Timeline that was left scrolled goes on from there.
  const homeFor = [rows, anchorDate, visibleDays, homeKey, back].join();
  const firstHome = useRef(homeFor);
  useEffect(() => {
    if (firstHome.current !== homeFor) firstHome.current = null;
    goHome(firstHome.current !== null && resume !== null ? Math.max(0, lead + resume) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, anchorDate, visibleDays, homeKey, back]);
  useEffect(() => {
    scrollBus.current.emit({ left: scrollRef.current?.scrollLeft ?? 0, top: scrollRef.current?.scrollTop ?? 0, cellW });
  }, [cellW, zoom, boxW]);
  useEffect(() => {
    places.current = null;
    report();
    fitNames();
  }); // after any redraw: the size, the zoom or the bars may have changed
  // The bar above the grid follows it. Its own scroll event comes a frame later, so one that only echoes the grid is let go: put back on the
  // grid it would stop a glide (the Today button) in its first frame.
  const echoed = useRef(null);
  const follow = (from, to) => () => {
    if (!to.current || to.current.scrollLeft === from.current.scrollLeft) return;
    if (from === topBar && echoed.current !== null && Math.abs(from.current.scrollLeft - echoed.current) < 1) return;
    to.current.scrollLeft = from.current.scrollLeft;
    echoed.current = to === topBar ? to.current.scrollLeft : null;
  };
  // Two fingers on the grid zoom it (the browser's own page zoom is switched off there, see touch-action below).
  // The latest zoom and handler are read through refs, so the touch listeners are attached once and not on every zoom step.
  const pinch = useRef({ d0: 0, z0: 1 });
  const zoomRef = useRef(zoom);
  const onZoomRef = useRef(onZoom);
  zoomRef.current = zoom;
  onZoomRef.current = onZoom;
  const canPinch = Boolean(onZoom);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !canPinch) return;
    const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e) => {
      if (e.touches.length === 2) pinch.current = { d0: gap(e.touches), z0: zoomRef.current };
    };
    const move = (e) => {
      if (e.touches.length !== 2 || !pinch.current.d0) return;
      if (e.cancelable) e.preventDefault();
      onZoomRef.current(pinch.current.z0 * (gap(e.touches) / pinch.current.d0));
    };
    const end = (e) => {
      if (e.touches.length < 2) pinch.current.d0 = 0;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [canPinch]);

  // When quick hold is off (the default) a drag anywhere draws a selection box instead.
  const marquee = useMarquee({ enabled: !placing && !pan, containerRef: scrollRef, picked, onPick });
  // Hand tool: dragging with a mouse moves the calendar (a finger already does). A drag never also opens what it ends on.
  const [panning, setPanning] = useState(false);
  const panStart = (e) => {
    const el = scrollRef.current;
    if (!pan || !el || e.pointerType === 'touch' || e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const left0 = el.scrollLeft;
    const top0 = el.scrollTop;
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      moved = true;
      setPanning(true);
      el.scrollLeft = left0 - (ev.clientX - x0);
      el.scrollTop = top0 - (ev.clientY - y0);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setPanning(false);
      if (moved) window.addEventListener('click', (ev) => ev.stopPropagation(), { capture: true, once: true });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const toggleBar = (b) =>
    onPick((prev) => {
      const next = new Set(prev);
      if (next.has(b.id)) next.delete(b.id);
      else next.add(b.id);
      return next;
    });

  // Bars in arrival order, so on a turnover day the later arrival is drawn on top.
  const bars = useMemo(() => {
    const out = [];
    const sorted = [...drawn].sort((x, y) => (x.check_in < y.check_in ? -1 : x.check_in > y.check_in ? 1 : x.id - y.id));
    for (const b of sorted) {
      if (b.status === 'cancelled') continue;
      if (hideDone && b.status === 'checked_out') continue; // hidden bars still hold their nights (useOccupancy), so nothing can be drawn over them
      const r = roomIndex.get(b.room_id);
      const g = r === undefined ? null : barGeometry(
        { rows, start, n, cellH }, b.check_in, b.check_out,
        dayFraction(b.check_in_time, defaultIn), dayFraction(b.check_out_time, defaultOut),
      );
      if (g) out.push({ b, r, g });
    }
    return out;
  }, [drawn, roomIndex, rows, start, n, cellH, defaultIn, defaultOut, hideDone]);

  // A booking just saved or moved stamps into its place and the grid scrolls to show it; a cancelled or deleted one fades and
  // shrinks out, and stamps back if Undo returns it. Only what changed is touched, and only when the bookings themselves change.
  const seen = useRef(null); // id -> where and what it was
  const gone = useRef(new Set());
  const lastBars = useRef({ start, n, map: new Map() });
  const [leaving, setLeaving] = useState([]);
  useLayoutEffect(() => {
    const now = new Map(bookings.filter((b) => b.status !== 'cancelled').map((b) => [b.id, `${b.room_id} ${b.check_in} ${b.check_out} ${b.status}`]));
    const before = seen.current;
    seen.current = now;
    const last = lastBars.current;
    if (!before) return;
    const left = [...before.keys()].filter((id) => id > 0 && !now.has(id));
    if (left.length && left.length <= 8 && last.start === start && last.n === n) {
      const out = left.map((id) => last.map.get(id)).filter(Boolean);
      left.forEach((id) => gone.current.add(id));
      if (out.length) setLeaving((l) => [...l, ...out]);
    }
    const expected = Date.now() < (expectRef?.current ?? 0);
    const changed = [...now].filter(([id, sig]) => before.get(id) !== sig && (gone.current.has(id) || (expected && id > 0))).map(([id]) => id);
    if (!changed.length || changed.length > 8) return;
    changed.forEach((id) => gone.current.delete(id));
    if (expected) expectRef.current = 0;
    const el = scrollRef.current;
    const found = changed.map((id) => gridRef.current?.querySelector(`[data-bid="${id}"]`)).filter(Boolean);
    found.forEach(stampIn);
    const first = found[0];
    if (!el || !first || !expected) return;
    if (rows) {
      const x = first.offsetLeft * zoom;
      if (x < el.scrollLeft + LABEL * zoom || x > el.scrollLeft + el.clientWidth - dayPx) el.scrollTo({ left: Math.max(0, x - LABEL * zoom - dayPx), behavior: 'smooth' });
    } else first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [bookings]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    lastBars.current = { start, n, map: new Map(bars.map((x) => [x.b.id, x])) };
  }, [bars]); // eslint-disable-line react-hooks/exhaustive-deps
  const vanish = (el) => {
    if (!el || el.dataset.out) return;
    el.dataset.out = '1';
    const key = Number(el.dataset.gone);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: still ? 'none' : 'scale(0.85)' }], { duration: 200, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' })
      .finished.then(() => setLeaving((l) => l.filter((x) => x.b.id !== key)), () => {});
  };

  // A tap on a room number washes its row (its column, in the month sheet) once.
  const wash = (r) => {
    const grid = gridRef.current;
    if (!grid?.animate) return;
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.className = 'pointer-events-none z-[1] bg-accent/25';
    el.style.gridRow = rows ? String(r + 2) : '2 / -1';
    el.style.gridColumn = rows ? '2 / -1' : String(r + 2);
    grid.appendChild(el);
    el.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' }).finished.then(() => el.remove(), () => el.remove());
  };

  // A real click anywhere in the timeline moves the day line to the day under the pointer (a bar gives the day clicked, not its first
  // day). A drag, a swept range or a pan is not a click, and the room labels are not a day. The click still does all it did before.
  useEffect(() => {
    const grid = gridRef.current;
    if (!rows || !grid || !onLineDay) return undefined;
    let from = null;
    const down = (e) => { from = { x: e.clientX, y: e.clientY }; };
    const click = (e) => {
      if (!e.detail || (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4)) return; // e.detail 0: the keyboard
      if (e.target.closest('[data-hdr=room]')) return;
      const edge = scrollRef.current.getBoundingClientRect().left + LABEL * zoom;
      if (e.clientX < edge) return;
      for (const head of grid.querySelectorAll('[data-day]')) {
        const r = head.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX < r.right) return onLineDay(head.dataset.day);
      }
      return undefined;
    };
    grid.addEventListener('pointerdown', down, true);
    grid.addEventListener('click', click, true);
    return () => {
      grid.removeEventListener('pointerdown', down, true);
      grid.removeEventListener('click', click, true);
    };
  }, [rows, onLineDay, zoom]);
  // The line slides from where it is (even part way through a slide) to the new day. Only a change of day slides: zoom and more
  // loaded days just redraw it where its day now is.
  const lineRef = useRef(null);
  const lineWas = useRef(null);
  useLayoutEffect(() => {
    const el = lineRef.current;
    if (!el) {
      lineWas.current = null;
      return;
    }
    const x = el.offsetLeft;
    const was = lineWas.current;
    lineWas.current = { day: lineDate, x };
    if (!was || was.day === lineDate) return;
    const shift = was.x + new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 - x;
    el.getAnimations().forEach((a) => a.cancel());
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ transform: `translateX(${shift}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }); // --ease-in-out
  });

  // While two fingers zoom, a small label says how many days are in view, and fades 600ms after they stop changing it.
  const [zoomNote, setZoomNote] = useState(false);
  const noteTimer = useRef(0);
  useEffect(() => {
    if (!rows || !pinch.current.d0) return;
    setZoomNote(true);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setZoomNote(false), 600);
  }, [zoom, rows]);
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  // The booking being filled in (see BookingWizard) as a see-through bar in each chosen room.
  const ghosts = useMemo(() => {
    if (!preview) return [];
    const out = [];
    for (const stay of preview.stays ?? [preview]) {
      for (const id of stay.roomIds) {
        const r = roomIndex.get(id);
        const g = r === undefined ? null : barGeometry(
          { rows, start, n, cellH }, stay.checkIn, stay.checkOut,
          dayFraction(stay.checkInTime ?? preview.checkInTime, defaultIn), dayFraction(stay.checkOutTime ?? preview.checkOutTime, defaultOut),
        );
        if (g) out.push({ room: `${id}-${stay.checkIn}-${stay.checkOut}`, roomId: id, checkIn: stay.checkIn, checkOut: stay.checkOut, r, g });
      }
    }
    return out;
  }, [preview, roomIndex, rows, start, n, cellH, defaultIn, defaultOut]);

  const heads = rooms.map((room, r) => (
    <RoomHead
      key={room.id}
      room={room}
      r={r}
      rows={rows}
      active={Boolean(activeRoomIds?.includes(room.id))}
      spot={spot?.roomId === room.id}
      onPick={canPick ? () => { wash(r); onBlank({ roomId: room.id }); } : undefined}
      compact={rows && cellH < (phone ? 22 : 30)}
      tiny={rows && cellH < 18}
      onToggle={onToggleRoom}
    />
  ));

  return (
    <div className="relative">
      {rows && !touchUi && ( // a finger scrolls the grid itself; the bar would only take height from the rooms
        <div
          ref={topBar}
          aria-hidden="true"
          onScroll={follow(topBar, scrollRef)}
          className="scroll-area mb-1 overflow-x-auto overflow-y-hidden rounded-lg border border-line bg-surface-2"
          style={navW ? { marginRight: navW + 8 } : undefined} // stays the width of the grid, not of the room bar beside it
        >
          <div ref={topInner} style={{ height: 1 }} />
        </div>
      )}
      {rows && (
        <p aria-hidden="true" className={`pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 whitespace-nowrap rounded-md bg-bar px-3 py-1 text-[0.9375rem] font-semibold text-on-ink transition-opacity duration-200 ${zoomNote ? 'opacity-100' : 'opacity-0'}`}>
          {inView} days
        </p>
      )}
      <div className={navW ? 'flex items-start gap-2' : ''}>
      <div
        ref={scrollRef}
        tabIndex={rows ? 0 : undefined}
        role={rows ? 'region' : undefined}
        aria-label={rows ? 'Room calendar. Use the arrow keys to scroll.' : undefined}
        onScroll={rows ? onTimelineScroll : () => { report(); fitNames(); }}
        onKeyDown={rows ? onGridKey : undefined}
        className={`scroll-area rounded-lg border border-line bg-surface ${
          rows ? 'no-scrollbar overflow-auto overscroll-contain' : 'min-h-64 overflow-auto overscroll-contain'
        } ${navW ? 'min-w-0 flex-1' : ''} [touch-action:pan-x_pan-y] ${pan ? (panning ? 'cursor-panning' : 'cursor-pan') : ''} ${avail ? '' : 'max-h-[calc(100dvh-17rem)]'}`}
        style={avail ? { height: winH } : undefined} // a fixed window: zooming changes what is inside it, never its size
        onPointerMove={placing ? selection.onPointerMove : undefined}
        onPointerDown={(e) => { panStart(e); marquee.onPointerDown(e); }}
        onClickCapture={marquee.onClickCapture}
      >
        <div
          className="grid select-none"
          ref={gridRef}
          role="grid"
          aria-label="Room availability"
          style={{ ...gridTemplate({ rows, n, rooms, cellW, cellH, fill: fillRows, head }), ...(rows ? dayColumns(n, cellW) : { minWidth: gridMinWidth({ rows, n, rooms, cellW }) }), minHeight: rows && avail ? Math.max(0, (winH - 2) / zoom) : undefined, zoom }}
        >
          <GridCorner />
          {rows ? days.map((d, i) => <DayHeader key={d} d={d} i={i} isToday={d === todayStr} narrow={cellW * zoom < 36} phone={phone} spot={spot?.d === d} onPick={canPick ? () => onBlank({ d }) : undefined} />) : heads}
          {rows ? heads : days.map((d, i) => <DayLabel key={d} d={d} i={i} isToday={d === todayStr} spot={spot?.d === d} onPick={canPick ? () => onBlank({ d }) : undefined} />)}

          {rooms.map((room, r) =>
            days.map((d, i) => (
              <GridCell
                key={`${room.id}-${d}`}
                room={room}
                d={d}
                free={placing && isFree(r, i)}
                selected={placing && selected(r, i)}
                draw={drawing}
                chip={sel && r === cornerR && i === cornerI ? `${roomCount > 1 ? `${roomCount}x` : ''}${nightCount}n` : null}
                r={r}
                i={i}
                rows={rows}
                act={cellAct}
                blank={!placing && !pan && Boolean(onBlank)}
                spot={spot?.roomId === room.id && (spot.d == null || spot.d === d)} // a picked day marks its header only, never a band down the grid
              />
            )),
          )}

          {/* The day line: one pale line (whatever the zoom; 1px, on a phone 3px and stronger, to be seen at arm's length) in the stamp's own green, under today's stamp, or under the day last
              clicked with a mouse (it slides there). Over the cells and behind the bars (z-[1]). It takes no taps and
              scrolls with its day. The month sheet runs its days downwards, so it has the stamp alone. */}
          {rows && lineAt >= 0 && lineAt < n && (
            <div ref={lineRef} data-day-line={lineDate} aria-hidden="true" className={`pointer-events-none relative justify-self-center ${phone ? 'bg-[color-mix(in_srgb,var(--accent)_65%,transparent)]' : 'bg-[color-mix(in_srgb,var(--accent)_38%,transparent)]'} dark:bg-[color-mix(in_srgb,var(--accent)_70%,transparent)]`} style={{ gridRow: '2 / -1', gridColumn: lineAt + 2, width: (phone ? 3 : 1) / zoom }} />
          )}

          {bars.map(({ b, r, g }) => (
            <BookingBar
              key={b.clientKey ?? b.id}
              b={b}
              g={g}
              rows={rows}
              style={place(r, g.a, g.len)}
              active={Boolean(activeIds?.has(b.id))}
              faded={Boolean(preview?.replaces?.includes(b.id))}
              large={roomy}
              phone={phone}
              selectMode={selecting}
              picked={Boolean(picked?.has(b.id))}
              onOpen={onOpen}
              onPick={toggleBar}
              onView={onView}
              onOpenGroup={onOpenGroup}
              movable={canEdit(b)}
              onMoveStart={resize.startResize}
              resizing={Boolean(changes?.some((c) => c.original.id === b.id))}
              onDelete={onDelete}
            />
          ))}

          {leaving.map(({ b, r, g }) => {
            const c = colorFor(b, settings);
            return <div key={`gone-${b.id}`} data-gone={b.id} ref={vanish} aria-hidden="true" className="pointer-events-none relative z-[1] rounded-lg border" style={{ ...place(r, g.a, g.len), ...g.margin, backgroundColor: c.bg, borderColor: c.border }} />;
          })}

          {(editBars || tabsOnPicked) && bars.map(({ b, r, g }) =>
            canEdit(b) ? <BarHandles key={`h-${b.clientKey ?? b.id}`} b={b} g={g} rows={rows} style={place(r, g.a, g.len)} onStart={resize.startResize} /> : null,
          )}

          {ghosts.map(({ room, roomId, checkIn, checkOut, r, g }) => (
            <GhostBar key={room} g={g} rows={rows} style={place(r, g.a, g.len)} tone={preview.tone} name={preview.name} hold={preview.status === 'on_hold'} onRemove={onRemoveDraft && !preview.locked ? () => onRemoveDraft(roomId, checkIn, checkOut) : undefined} />
          ))}
        </div>
      </div>
      {navW > 0 && (
        <LiveRoomNavigator
          bus={scrollBus.current}
          scrollRef={scrollRef}
          rooms={rooms}
          inView={rowsInView}
          width={navW}
          height={winH}
          minView={(boxH / zoom - head) / MAX_ROW_PX}
          maxView={(boxH / zoom - head) / fitRow}
          onView={changeRowView}
          rowPx={rowPx}
        />
      )}
      </div>

      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      {resize.drag && resize.drag.x !== undefined && (
        <p
          aria-live="polite"
          className="pointer-events-none fixed z-[60] rounded-lg bg-bar px-3 py-1 text-sm font-medium text-on-ink shadow-lg"
          style={{ left: resize.drag.x + 14, top: resize.drag.y + 16 }}
        >
          {rooms.find((r) => r.id === resize.drag.roomId)?.number ? `Room ${rooms.find((r) => r.id === resize.drag.roomId).number}: ` : ''}
          {fmtDayMonth(resize.drag.checkIn)} to {fmtDayMonth(resize.drag.checkOut)}, {nightsLabel(diffDays(resize.drag.checkIn, resize.drag.checkOut))}
        </p>
      )}
      {marquee.box && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[45] rounded-sm border border-accent bg-accent/15"
          style={marquee.box}
        />
      )}
      {rows && fitW > 0 && !touchUi && (
        <div className="-mt-px flex items-center gap-2 text-sm text-muted">
          <div className="min-w-0 flex-1">
            <LiveTimelineNavigator
              bus={scrollBus.current}
              scrollRef={scrollRef}
              n={n}
              cellW={cellW}
              zoom={zoom}
              boxW={boxW}
              span={visibleDays}
              minScale={MIN_WIDTH_SCALE}
              maxScale={MAX_WIDTH_SCALE}
              onScale={changeScale}
              onScaleEnd={saveScale}
            />
          </div>
          <LiveDays bus={scrollBus.current} scrollRef={scrollRef} cellW={cellW} zoom={zoom} boxW={boxW} />
          <button type="button" className="btn btn-sm btn-icon shrink-0" title={`Default view: ${visibleDays} days fill the screen, from the first day`} aria-label="Reset to the default view" onClick={resetNav}>
            <ArrowCounterClockwise size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      <SelectionSummary summary={summary} />
      <Presence show={Boolean(sel?.pending)}><TouchBar summary={summary} onCancel={selection.cancel} onHold={selection.confirm} /></Presence>
    </div>
  );
}

// The two navigator bars, each following the scroll position on its own so the grid is not redrawn on every scroll frame.
function LiveRoomNavigator({ bus, scrollRef, rowPx, ...rest }) {
  const { top } = useScrollPos(bus, scrollRef);
  return <RoomNavigator scrollRef={scrollRef} rowPx={rowPx} first={top / rowPx} {...rest} />;
}
function LiveTimelineNavigator({ bus, scrollRef, cellW, zoom, boxW, ...rest }) {
  const { left, cellW: w = cellW } = useScrollPos(bus, scrollRef);
  return <TimelineNavigator scrollRef={scrollRef} dayPx={w * zoom} first={left / (w * zoom)} inView={(boxW / zoom - LABEL) / w} {...rest} />;
}
function LiveDays({ bus, scrollRef, cellW, zoom, boxW }) {
  const { cellW: w = cellW } = useScrollPos(bus, scrollRef);
  return <span className="w-16 shrink-0 text-right tabular-nums"><span className="font-mono">{Math.max(1, Math.round((boxW / zoom - LABEL) / w))}</span> days</span>;
}

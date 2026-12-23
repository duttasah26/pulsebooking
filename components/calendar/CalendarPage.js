import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Trash, X } from '@phosphor-icons/react';
import BookingSheet from '../booking/BookingSheet';
import HoldButton from '../HoldButton';
import { useRouter } from 'next/router';
import RoomGrid, { MAX_WIDTH_SCALE, MIN_WIDTH_SCALE } from './RoomGrid';
import OccupancyMonth from './OccupancyMonth';
import DayView from './DayView';
import CalendarToolbar from './CalendarToolbar';
import ZoomBar, { clampZoom } from './ZoomBar';
import ModeBanner from './ModeBanner';
import BookingPanel from './BookingPanel';
import ToolRail from './ToolRail';
import HelpGuide from './HelpGuide';

// Wide screens: the slim tool pane on the left, then the calendar, then the booking dock (written out in full so Tailwind can see them).
// The calendar always leaves a slim column on the right (the width of the folded tab). Open, the booking panel lies over that
// column and the calendar's right side (see Dock overlay); folded, its tab sits in the column. Either way the calendar never
// changes size when the panel opens or closes.
const WITH_TOOLS = { open: 'lg:grid-cols-[4.5rem_minmax(0,1fr)_2.75rem]', folded: 'lg:grid-cols-[4.5rem_minmax(0,1fr)_2.75rem]' };
import { useToast } from '../Toast';
import Presence from '../Presence';
import { useSettings } from '../SettingsProvider';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { clearBookingDraft } from '../booking/useBookingForm';
import { success, tick } from '../../lib/haptics';
import { useStoredState } from '../../lib/useStoredState';
import { useCalendarParams } from './useCalendarParams';
import { NEW_BOOKING, restoreDraft } from '../../lib/newBooking';
import TodaySummary from './TodaySummary';
import PinnedBookings from './PinnedBookings';
import { useApi } from '../../lib/useApi';
import { useShowDone } from '../../lib/devicePrefs';
import { useBookingData } from './useBookingData';
import { useHistory } from './useHistory';
import { useHoldActions } from './useHoldActions';
import { stepDate } from './calendarNav';
import { createViewStore, useViewState } from './viewStore';
import { stampToday } from './todayMotion';
import { useSavedStamp } from './useSavedStamp';
import { slideIn } from '../Motion';
import { VIEWS } from './useCalendarParams';
import { deriveFloors } from './floors';
import { addDays, diffDays, daysInMonth, monthStart, range, today, addMonths, fmtMonth, fmtShort } from '../../lib/dates';

/*
  The calendar page. How booking works here:
    - A drag places an on-hold booking straight away; there is no separate draft step. On a phone nothing is created on the grid: bookings and holds only through the form.
    - The panel then opens on that hold. Type an organization or name and it becomes the hold's label; add the guest
      and change the status to confirm it. Click a room number to hold another room on the same hold.
    - X on a hold removes that room. Undo puts it back.
    - Clicking any booking shows its details; the pencil edits it. The blank form is for entering a booking by hand.
  The work is split up: useCalendarParams (URL), useBookingData (fetching + instant updates), useHoldActions (place,
  remove, add a room), CalendarToolbar, RoomGrid, ZoomBar and BookingPanel.
*/
export default function CalendarPage() {
  const router = useRouter();
  const toast = useToast();
  const { ready: settingsReady } = useSettings();
  const wide = useMediaQuery('(min-width: 1024px)');
  const short = useMediaQuery('(orientation: landscape) and (max-height: 500px)'); // a phone held sideways
  const rail = wide; // the tool pane on the left (desktop only: a phone is for looking, upright or sideways)
  const narrow = useMediaQuery('(max-width: 767px)');
  const phone = !wide && (narrow || short); // a phone, upright or sideways: the calendar comes first, with no tools
  const { view, date, span, floors, set } = useCalendarParams();

  const [quickHold, setQuickHold] = useStoredState('pulse.quickHold', false, { parse: (raw) => raw === '1', serialize: (v) => (v ? '1' : '0') }); // off: dragging selects
  const [colScale, setColScale] = useStoredState('pulse.dayWidth', 1, { parse: (raw) => { const v = Number(raw); return v >= MIN_WIDTH_SCALE && v <= MAX_WIDTH_SCALE ? v : undefined; } }); // timeline day width
  const [preview, setPreview] = useState(null); // ghost of the booking being filled in, drawn on the grid
  const [picked, setPicked] = useState(() => new Set());
  const [drawing, setDrawing] = useState(false); // New Booking is waiting for you to draw the stay on the calendar
  const [draftKey, setDraftKey] = useState(0); // changes to start the New Booking form over (the X on its bar)
  const [drawn, setDrawn] = useState(null); // the nights just drawn: { roomIds, checkIn, checkOut, n }, handed to the form
  const [hand, setHand] = useState(false); // the Hand tool: dragging moves the calendar around
  const [touchSelect, setTouchSelect] = useState(false); // phones: the Select tool, where a tap picks a booking instead of opening it
  const [helpOpen, setHelpOpen] = useState(false); // the "How to use" guide
  const [newOpen, setNewOpen] = useState(false); // phones: the New Booking sheet
  const [pending, setPending] = useState(null); // dates changed by dragging, waiting for Save in the details: { items }
  const keepPending = useRef(false); // set while Undo brings a dropped change back
  const [spot, setSpot] = useState(null); // the empty cell last clicked, marked like a selected cell in a spreadsheet: { roomId, d }
  const [editSelection, setEditSelection] = useState(false); // the selected bookings' names as editable cells
  const [viewPicked, setViewPicked] = useState(false); // show the details of everything picked, side by side
  const [panel, setPanel] = useState(null); // { booking, key?, editing } while a booking or hold is open
  const [formOpen, setFormOpen] = useStoredState('pulse.formOpen', true, { parse: (raw) => raw !== '0', serialize: (v) => (v ? '1' : '0') });
  const [showDone, setShowDone] = useShowDone(); // show or hide stays that have checked out (also a choice in Settings)
  const [zoom, setZoom] = useStoredState('pulse.zoom', 1, { parse: (raw) => { const z = Number(raw); return z >= 0.6 && z <= 1.6 ? z : undefined; } });

  // Everything date-based is computed on the client only, so server and browser never disagree about "today".
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Timeline: `span` days fill the screen and the days after them are already loaded behind the scrollbar; scrolling
  // near the end loads another screen's worth (up to a year).
  const [windows, setWindows] = useState(3);
  const [homeKey, setHomeKey] = useState(0); // bumping it scrolls the timeline back to its first day
  // Days the timeline has been scrolled and where today is: a store, not state, so scrolling never re-renders the grid.
  const [viewStore] = useState(createViewStore);
  useEffect(() => {
    setWindows(3);
  }, [view, date, span]);
  // The page itself reads the scroll position only while a room is picked (the Today tile counts that room over the days on screen).
  const shift = useViewState(viewStore, (s) => (spot?.roomId != null && !spot.d ? s.shift : 0));
  const shownDate = view === 'timeline' ? addDays(date, shift) : date;
  // Without a grid the toolbar is told where today is from the date alone.
  useEffect(() => {
    if (view === 'day') viewStore.set({ shift: 0, side: date === today() ? 0 : date < today() ? 1 : -1 });
    else if (view === 'calendar') viewStore.set({ shift: 0, side: monthStart(date) === monthStart(today()) ? 0 : date < today() ? 1 : -1 });
  }, [view, date, viewStore]);
  const timelineDays = Math.min(366, span * windows);
  // "Month" in the timeline is the calendar month (1st to last day), not 30 days from today; next and previous then step by whole months.
  const monthAligned = view === 'timeline' && date === monthStart(date) && span === daysInMonth(date);
  const goMonth = (dir) => {
    const d = addMonths(date, dir);
    set({ date: d, span: daysInMonth(d) });
  };
  // The timeline begins on the 1st of the month of its start date, and nothing earlier is loaded, so you cannot scroll
  // back past it; `lead` is just how far into the month the start date is (0 when the view opens on the 1st).
  // A phone opened on today starts one day earlier, so that day (perhaps in the month before) is loaded too.
  const back = phone && view === 'timeline' && date === today() ? 1 : 0;
  const lead = view === 'timeline' ? diffDays(monthStart(addDays(date, -back)), date) : 0;
  const data = useBookingData({ view, date, span, windows, lead, enabled: mounted && router.isReady });
  const { rooms, bookings, bookingList, isBusy } = data;
  const roomList = rooms.data ?? [];

  // The open booking as the latest list has it, and (for a hold) every room held together with it.
  const panelBooking = panel ? bookingList.find((b) => b.id === panel.booking.id) ?? panel.booking : null;
  const isHoldOpen = panelBooking?.status === 'on_hold';
  // Rooms booked together (a hold or a booking made for several rooms) share a group: details, saving and deleting
  // apply to all of them.
  const fullGroup = useMemo(() => {
    if (!panelBooking) return null;
    if (!panelBooking.group_id) return isHoldOpen ? [panelBooking] : null;
    return bookingList.filter((b) => b.group_id === panelBooking.group_id && b.status === panelBooking.status);
  }, [isHoldOpen, panelBooking, bookingList]);
  // A booking opens on its own. Its whole group (the other rooms booked with it) shows only after a double-click.
  const group = panel?.grouped ? fullGroup : null;
  const groupCount = !panel?.grouped && fullGroup && fullGroup.length > 1 ? fullGroup.length : 0;
  const showGroup = () => setPanel((p) => (p ? { ...p, grouped: true } : p));

  const history = useHistory({ onError: (err) => toast({ message: err.message, tone: 'problem' }) });
  const { placeHold, removeMany, removeBooking, toggleRoom, confirmHold, putOnHold, resizeBookings, renameBookings, editMany } = useHoldActions({
    data, panelState: { panel, setPanel, panelBooking, group: fullGroup, wide }, rooms: roomList, toast, history,
  });

  const closePanel = () => setPanel(null);
  const stopSelecting = () => {
    setPicked(new Set());
    setViewPicked(false);
  };
  // Picking exactly one booking on a wide screen shows its own details at once (several show as cards, see `selection`).
  // This hook sits above the early return below, so it runs on every render.
  useEffect(() => {
    if (!wide || picked.size !== 1) return;
    const only = bookingList.find((b) => b.id === [...picked][0]);
    if (only) setPanel({ booking: only, editing: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, wide]);

  // An unsaved dragged change: Escape cancels it, so does switching tool or opening some other booking.
  useEffect(() => {
    if (!pending) return;
    const onKey = (e) => e.key === 'Escape' && setPending(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);
  // Changing what is picked (a click on empty calendar, another booking, Unselect) drops a dragged change that belongs to the old
  // selection. It only runs when the selection itself changes, so a change just dragged is never dropped by its own drag.
  useEffect(() => {
    if (keepPending.current) {
      keepPending.current = false;
      return;
    }
    if (pending && !pending.items.every((i) => picked.has(i.original.id))) setPending(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);
  useEffect(() => {
    if (pending && !quickHold) setPending(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickHold]);
  useEffect(() => {
    if (!pending || !panel) return;
    if (picked.size > 1) return; // the selection panel is showing it
    if (!pending.items.some((i) => i.original.id === panel.booking.id)) setPending(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel?.booking.id]);
  useEffect(() => {
    if (picked.size < 2) setEditSelection(false);
  }, [picked.size]);

  // Ctrl+Z undoes, Ctrl+Shift+Z (or Ctrl+Y) redoes, unless you are typing in a field.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) history.undo();
      else if ((k === 'z' && e.shiftKey) || k === 'y') history.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [history.undo, history.redo]);

  // Escape unpicks everything.
  useEffect(() => {
    if (picked.size === 0) return;
    const onKey = (e) => e.key === 'Escape' && stopSelecting();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [picked.size]);
  // The Select and Hold tools (in the pane on the left, or the toolbar on narrow screens, which also has Open and Select).
  // A click on empty calendar (no booking under it) clears everything: the open panel, the selection, and any change waiting for
  // Save. Nothing is asked and nothing is saved. The tool stays as it is.
  const clearAll = (where) => {
    if (pending) {
      const dropped = pending;
      // A click on empty calendar clears the selection a moment before this runs, so what was picked is read back from the change
      // itself: the bookings it moves or stretches are the ones to pick again.
      const wasPicked = picked.size ? new Set(picked) : new Set(dropped.items.map((i) => i.original.id));
      toast({
        message: 'Change not saved',
        tone: 'info',
        actionLabel: 'Undo',
        important: true,
        onAction: () => {
          keepPending.current = true; // the selection comes back with it, so the change is not dropped again
          setPicked(wasPicked);
          setPending(dropped);
        },
      });
    }
    setPending(null);
    setEditSelection(false);
    closePanel();
    stopSelecting();
    setSpot(where && (where.roomId != null || where.d) ? where : null);
  };
  // The mark goes as soon as anything else is happening: a booking opened or picked, or another tool in use.
  useEffect(() => {
    if (panel || picked.size > 0 || drawing || quickHold || hand) setSpot(null);
  }, [panel, picked, drawing, quickHold, hand]);
  // Open is the way out of every other tool. If anything was left unsaved (a dragged move or stretch waiting for Save, a half-edited
  // form, a selection being changed) it is simply dropped and the panel closes: no question, nothing saved.
  const toggleMouseTool = () => {
    if (pending || picked.size > 0 || editSelection || panel?.editing) {
      setPending(null);
      setEditSelection(false);
      closePanel();
    }
    setDrawing(false);
    stopSelecting();
    setTouchSelect(false);
    setHand(false);
    setQuickHold(false);
  };
  const toggleSelectTool = () => {
    setDrawing(false);
    setQuickHold(false);
    setHand(false);
    setTouchSelect(true);
  };
  const toggleHoldTool = () => {
    setDrawing(false);
    setTouchSelect(false);
    setHand(false);
    setQuickHold(!quickHold);
  };
  // New Booking: open the form and let the calendar fill it in. Tap or drag nights; the rooms and days go into the form and
  // nothing is held until the form is confirmed. On a phone the form opens directly: bookings and holds only through the form, never drawn on the grid.
  const startNew = () => {
    stopSelecting(); // anything still picked would keep the selection panel in front of the new form
    setTouchSelect(false);
    setHand(false);
    setQuickHold(false);
    setDrawn(null);
    if (phone) {
      restoreDraft(); // a hidden form comes back with what was typed (sideways: the toolbar button)
      // A phone books only through the form: no drawing mode, the form opens empty and its own pickers choose dates and rooms.
      setDrawing(false);
      setNewOpen(true);
      return;
    }
    setDrawing(true);
    if (wide) {
      closePanel();
      setFormOpen(true);
    }
  };
  const stopDrawing = () => {
    setDrawing(false);
    setDrawn(null);
    setPreview(null);
  };
  // The X on one ghost bar: nothing was saved. It takes away just that room's stay; the last one left empties the form.
  const removeGhost = (roomId, checkIn, checkOut) => {
    const total = (preview?.stays ?? []).reduce((sum, s) => sum + s.roomIds.length, 0);
    if (total <= 1) return dropDraft();
    setDrawn({ remove: { roomId, checkIn, checkOut }, n: Date.now() });
  };
  // Forget the whole draft and empty the form (used when its only stay is removed).
  const dropDraft = () => {
    clearBookingDraft();
    stopDrawing();
    setDraftKey((k) => k + 1);
  };
  // Every stay drawn (and every room number clicked) is handed to the form, which decides what it adds: rooms for the same
  // days join the booking, other days become a further stay in it. Rooms need not sit side by side (101, 203, 303).
  const drawStay = (range) => {
    setDrawn({ ...range, n: Date.now() });
    if (!wide) {
      setDrawing(false);
      setNewOpen(true);
    }
  };
  const toggleDrawRoom = (roomId) => setDrawn({ toggle: roomId, n: Date.now() });
  const toggleHandTool = () => {
    setDrawing(false);
    setTouchSelect(false);
    setQuickHold(false);
    setHand(true);
  };
  // New Booking asked for from outside the calendar (the tab bar, or ?new=1 from another page). It waits until the rooms are in.
  const [wantNew, setWantNew] = useState(false);
  useEffect(() => {
    const onAsk = (e) => { e.preventDefault(); setWantNew(true); };
    window.addEventListener(NEW_BOOKING, onAsk);
    return () => window.removeEventListener(NEW_BOOKING, onAsk);
  }, []);
  useEffect(() => {
    if (!router.isReady || !router.query.new) return undefined;
    setWantNew(true);
    // A moment later, after useCalendarParams has put the saved view back (which drops ?new on its own).
    const timer = setTimeout(() => {
      const { new: _new, ...rest } = router.query;
      router.replace({ pathname: '/', query: rest }, undefined, { shallow: true });
    }, 100);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query]);
  useEffect(() => {
    if (!wantNew || !mounted || !router.isReady || !settingsReady || !roomList.length) return;
    setWantNew(false);
    setPending(null); // an open booking closes, with any unsaved drag, and the new form takes its place
    setPanel(null);
    startNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantNew, mounted, router.isReady, settingsReady, roomList.length]);
  // Escape leaves On Hold, Select, Hand or New Booking and goes back to Open (not while typing in a field).
  useEffect(() => {
    if (!drawing && !quickHold && !touchSelect && !hand) return;
    const onKey = (e) => {
      if (e.key !== 'Escape' || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (drawing) stopDrawing();
      else toggleMouseTool();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, quickHold, touchSelect, hand]);
  // Hold drags end here: the change is shown on the grid and waits for Save in the details (or in the selection).
  const holdPending = (items) => {
    setPending({ items });
    if (picked.size < 2) {
      setPanel({ booking: items[0].original, editing: false });
      setFormOpen(true);
    }
  };
  const savePending = () => {
    const items = pending.items;
    expectSaved.current = Date.now() + 5000;
    setPending(null);
    resizeBookings(items);
  };
  // What moves together with a booking that is dragged: everything selected with it, or the open group.
  const linkedFor = (b) => {
    if (picked.size > 1 && picked.has(b.id)) return bookingList.filter((x) => picked.has(x.id));
    if (panel?.grouped && group?.some((g) => g.id === b.id)) return group;
    return [b];
  };
  const saveNames = async (changes) => {
    setEditSelection(false);
    await renameBookings(changes);
  };
  const openGroup = (booking) => {
    setPanel({ booking, editing: false, grouped: true });
    setFormOpen(true);
  };
  const openEdit = (booking) => {
    setPanel({ booking, editing: false });
    setFormOpen(true);
  };
  // Coming from the header search (/?open=<booking id>): once that booking is loaded, open it in the panel. Its bar lights up on the
  // calendar like any open booking, and the address goes back to plain.
  useEffect(() => {
    const id = Number(router.query.open);
    if (!router.isReady || !id) return;
    const found = bookingList.find((b) => b.id === id);
    if (!found) return;
    if (found.group_id && bookingList.some((b) => b.id !== found.id && b.group_id === found.group_id)) openGroup(found); // every room of the party lights up
    else openEdit(found);
    const { open: _open, ...rest } = router.query;
    router.replace({ pathname: '/', query: rest }, undefined, { shallow: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.open, bookingList]);
  // With a mouse the grid's day line goes to the day clicked; the Today button, and Escape with nothing else to close, send it home.
  const mouse = useMediaQuery('(hover: hover) and (pointer: fine)');
  const [lineDay, setLineDay] = useState(null); // null: today
  const holding = Boolean(pending || picked.size || drawing || quickHold || touchSelect || hand); // what Escape already closes (the booking panel is not one)
  useEffect(() => {
    if (!lineDay) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || holding || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (document.querySelector('[role=dialog], [role=menu], [role=listbox]')) return;
      setLineDay(null);
    };
    window.addEventListener('keydown', onKey, true); // first, so it sees what was open before that closes
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lineDay, holding]);
  const gridApi = useRef(null); // the grid's glide to today
  const expectSaved = useRef(0); // until when a changed booking is one just dragged and saved here (it stamps into place)
  const [stamp, setStamp] = useState(0); // presses of the Today button: each one stamps the date
  // Today, in every view: glide there if it is loaded, else move to it; then the date stamps wherever it is drawn.
  const goToday = () => {
    tick();
    setLineDay(null);
    setStamp((k) => k + 1);
    const glided = (view === 'timeline' || view === 'month') && gridApi.current?.();
    if (!glided) {
      set({ date: today() });
      setHomeKey((k) => k + 1);
    }
    setTimeout(stampToday, 300);
  };
  // The view tabs: the new view arrives from the side its tab sits on.
  const viewBox = useRef(null);
  const lastView = useRef(view);
  useEffect(() => {
    const at = (key) => VIEWS.findIndex((v) => v.key === key);
    const dir = Math.sign(at(view) - at(lastView.current));
    lastView.current = view;
    if (dir) slideIn(viewBox.current, dir * 16);
  }, [view]);
  // A save from the booking form stamps the booking where it landed.
  useSavedStamp({ box: viewBox, bookingList, view, date, days: timelineDays, set });
  const reload = (message, entry) => {
    bookings.reload();
    if (entry) history.push(entry); // a save from the form is undoable too
    const tone = message === 'Hold placed' ? 'hold' : 'done'; // the form sends the words only
    if (entry && message) {
      toast({ message, tone, actionLabel: 'Undo', onAction: () => history.undoEntry(entry) });
      if (!message.startsWith('Hold')) success(); // holds from the grid get their haptic in useHoldActions; a saved booking gets one here
    } else if (message) toast({ message, tone, duration: 3000 });
  };

  // Arrivals, departures and stays beside the title. They follow what you clicked: nothing is Today; a date is that day; a room is that
  // room over the days on screen; a cell is that room on that day. Counted from the bookings already loaded (cancelled ones left out).
  // The plain "Today" counts come from their own request (yesterday to tomorrow), so they stay right when the calendar shows another month.
  const todayRows = useApi(mounted ? `/api/bookings?from=${addDays(today(), -1)}&to=${addDays(today(), 1)}` : null).data;
  // Room nights sold this month (every night of every room, cancelled stays left out; the same count the Overview's month figure uses).
  const thisMonth = monthStart(today());
  const nextMonth = addMonths(thisMonth, 1);
  const monthRows = useApi(mounted ? `/api/bookings?from=${thisMonth}&to=${nextMonth}` : null).data;
  const monthNights = Array.isArray(monthRows)
    ? monthRows.filter((b) => b.status !== 'cancelled').reduce((sum, b) => sum + Math.max(0, diffDays(b.check_in > thisMonth ? b.check_in : thisMonth, b.check_out < nextMonth ? b.check_out : nextMonth)), 0)
    : null;
  const summaryReady = Boolean(rooms.data) && Array.isArray(todayRows) && monthNights !== null; // until then the tile is a skeleton, never a "0 staying" that is not true
  const todaySummary = useMemo(() => {
    if (!summaryReady) return <TodaySummary loading />;
    const room = spot?.roomId != null ? (rooms.data ?? []).find((r) => r.id === spot.roomId) : null;
    let from;
    let to;
    let label;
    if (spot?.d) {
      from = spot.d;
      to = spot.d;
      label = fmtShort(spot.d) + (room ? `, Room ${room.number}` : '');
    } else if (room) {
      from = shownDate;
      to = addDays(shownDate, (view === 'timeline' ? span : 1) - 1);
      label = `Room ${room.number}`;
    } else {
      from = today();
      to = from;
      label = 'Today';
    }
    const source = !spot && !room && Array.isArray(todayRows) ? todayRows : bookingList;
    const live = source.filter((b) => b.status !== 'cancelled' && (!room || b.room_id === room.id));
    const stayers = live.filter((b) => b.check_in <= to && b.check_out > from);
    // The month line follows what was picked: a room's own nights when a room is picked, the whole property's otherwise. One cell (a day in a
    // room) answers the real question, free or who is staying, instead of a count.
    const nightsIn = (list) => list.filter((b) => b.status !== 'cancelled').reduce((sum, b) => sum + Math.max(0, diffDays(b.check_in > thisMonth ? b.check_in : thisMonth, b.check_out < nextMonth ? b.check_out : nextMonth)), 0);
    const monthShown = room && Array.isArray(monthRows) ? nightsIn(monthRows.filter((b) => b.room_id === room.id)) : monthNights;
    const cell = spot?.d && room ? { free: stayers.length === 0, name: stayers[0]?.name } : null;
    return (
      <TodaySummary
        label={label}
        arriving={live.filter((b) => b.check_in >= from && b.check_in <= to).length}
        leaving={live.filter((b) => b.check_out >= from && b.check_out <= to).length}
        staying={room ? stayers.length : new Set(stayers.map((b) => b.room_id)).size}
        total={room ? undefined : (rooms.data ?? []).length || undefined}
        monthNights={monthShown}
        inRoom={Boolean(room)}
        cell={cell}
        monthName={fmtMonth(thisMonth).split(' ')[0]}
      />
    );
  }, [bookingList, todayRows, spot, rooms.data, shownDate, span, view, monthNights, monthRows, thisMonth, nextMonth, summaryReady]);
  // On a phone the calendar fills the screen exactly, so the page itself never scrolls: only the calendar does. Locking it also stops
  // the browser's address bar from sliding in and out, which would change the height the grid was sized to. Only the grids (Timeline
  // and Month) are sized to the screen: the Day lists and the Occupancy month are taller than a phone, so their page scrolls.
  useEffect(() => {
    if (!phone || (view !== 'timeline' && view !== 'month')) return undefined;
    const html = document.documentElement;
    const prev = [html.style.overflowY, html.style.overscrollBehavior];
    html.style.overflowY = 'hidden';
    html.style.overscrollBehavior = 'none';
    return () => { [html.style.overflowY, html.style.overscrollBehavior] = prev; };
  }, [phone, view]);
  // A phone is for looking: it has no tools, so a tool left on from a wider screen is switched off, and taps simply open bookings.
  useEffect(() => {
    if (!phone) return;
    setDrawing(false);
    setQuickHold(false);
    setTouchSelect(false);
    setHand(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);
  if (!mounted || !router.isReady || !settingsReady) return <PageSkeleton />;

  // Keyboard, as in other booking calendars: T jumps to today, N starts a new booking. Only while focus is inside the calendar
  // area (it takes focus when you click it), so a single key never fires from elsewhere on the page (WCAG 2.1.4), and never while
  // typing in a field.
  const onCalendarKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (e.key === 't' || e.key === 'T') {
      goToday();
    } else if ((e.key === 'n' || e.key === 'N') && roomList.length > 0 && !drawing) {
      startNew();
    }
  };

  const { floorKeys, shownFloors, visibleRooms } = deriveFloors(roomList, floors);
  const visibleIds = new Set(visibleRooms.map((r) => r.id));
  const visibleBookings = bookingList.filter((b) => visibleIds.has(b.room_id));
  const toggleFloor = (f) => {
    const next = new Set(shownFloors);
    if (next.has(f)) next.delete(f);
    else next.add(f);
    set({ floors: next.size === 0 || next.size === floorKeys.length ? '' : [...next].sort().join(',') });
  };

  const failed = rooms.error || bookings.error;
  const showGrid = view === 'timeline' || view === 'month';
  // The strip with View, Delete and Unselect shows while anything is picked.
  const selecting = showGrid && (picked.size > 0 || touchSelect);
  const selectOnly = touchSelect && !drawing && !quickHold && !hand; // Select is the only mode on
  const pickedBookings = bookingList.filter((b) => picked.has(b.id) && visibleIds.has(b.room_id)); // never delete what a floor filter hides
  const deletePicked = () => {
    removeMany(pickedBookings);
    setPicked(new Set());
    setViewPicked(false);
  };
  // Several picked bookings back on hold at once (only confirmed and checked-in ones can go back), and changed together.
  const holdable = pickedBookings.filter((b) => b.status === 'confirmed' || b.status === 'checked_in');
  const holdPicked = (list = holdable) => { if (list.length) putOnHold(list[0], { targets: list }); };
  const editPicked = (change) => editMany(pickedBookings, change);
  // Confirm every hold in the selection (a hold of several rooms is confirmed once, as a whole).
  const confirmPicked = (holds) => {
    const seen = new Set();
    for (const h of holds) {
      const key = h.group_id ?? `id-${h.id}`;
      if (!seen.has(key)) confirmHold(h, { targets: holds.filter((x) => (x.group_id ?? 'id-' + x.id) === key) });
      seen.add(key);
    }
  };
  // Wide screens show what is picked in the panel at once (no View button): several as cards, one as its own details.
  // Narrow screens keep a View button, because a pop-up in the way would stop you picking more.
  const selection = selecting && pickedBookings.length > 1 && (wide || viewPicked) ? pickedBookings : null;
  // Deleting what is picked needs a hold when any of it is a real booking; holds alone delete with a click.
  const pickedHasBookings = pickedBookings.some((b) => b.status !== 'on_hold');
  const blank = roomList.length
    ? { mode: 'create', onPreview: setPreview, drawn, onDone: stopDrawing, resetKey: draftKey, defaults: { roomIds: [], checkIn: '', checkOut: '' } } // nothing chosen for you: no room, no dates
    : null;
  const grid = wide ? (formOpen ? WITH_TOOLS.open : WITH_TOOLS.folded) : '';

  // What is picked, with View / Delete / Done. It sits in the line under the grid (where the hint is), so it never pushes
  // the calendar down when it appears.
  // Nothing picked yet: the Select banner below already says what to do (and has Done), so the strip waits for the first pick.
  // An upright phone has no room for it all in one line: the count, View and Unselect sit on the first, and the pair that acts
  // on what is picked goes side by side on a second. A message stands above the strip, never over it.
  const pairRow = 'contents max-sm:order-last max-sm:grid max-sm:w-full max-sm:auto-cols-fr max-sm:grid-flow-col max-sm:gap-2';
  const selectionStrip = selecting && pickedBookings.length > 0 ? (
    <div role="status" data-below-grid data-toast-avoid className="no-scrollbar flex h-14 items-center gap-2 overflow-x-auto rounded-lg bg-bar px-2 text-[0.9375rem] text-on-ink max-sm:h-auto max-sm:flex-wrap max-sm:py-2">
      <span className="min-w-0 flex-1 shrink-0 whitespace-nowrap px-2 font-semibold">
        {pending ? 'Change not saved yet' : pickedBookings.length > 0 ? `${pickedBookings.length} selected` : 'Tap a booking to pick it'}
      </span>
      {/* A stretched or moved booking waits here, always in view, for a plain choice: keep it or drop it. */}
      {pending ? (
        <div className={pairRow}>
          <button type="button" className="btn btn-inverse shrink-0 max-sm:px-2" onClick={() => setPending(null)} title="Put the booking back as it was (or press Esc)">
            Cancel Change
          </button>
          <button type="button" className="btn btn-primary shrink-0 max-sm:px-2" onClick={savePending}>
            Save Change
          </button>
        </div>
      ) : (
        <>
        {!wide && pickedBookings.length > 0 && (
          <button type="button" className="btn btn-inverse shrink-0 max-sm:px-2" onClick={() => (pickedBookings.length === 1 ? openEdit(pickedBookings[0]) : setViewPicked(true))}>
            View{pickedBookings.length > 1 ? <span className="max-sm:hidden"> {pickedBookings.length}</span> : null}
          </button>
        )}
        <div className={pairRow}>
        {/* With the panel open beside the calendar, Put on Hold and Delete live at the foot of the panel; repeating them
            here gave two of each. The bar then just counts and lets go. */}
        {!(wide && formOpen) && holdable.length > 0 && (
          <button type="button" className="btn btn-hold shrink-0 max-sm:px-2 max-sm:gap-1" onClick={() => holdPicked()} title="Put the confirmed bookings picked back on hold">
            <Clock size={16} /> <span>Put on Hold<span className="max-sm:hidden"> {holdable.length}</span></span>
          </button>
        )}
        {wide && formOpen ? null : pickedHasBookings ? (
          <HoldButton className="btn btn-danger shrink-0 max-sm:px-2 max-sm:gap-1" onConfirm={deletePicked}>
            <Trash size={16} /> <span>Hold to Delete<span className="max-sm:hidden"> {pickedBookings.length}</span></span>
          </HoldButton>
        ) : (
          <button type="button" className="btn btn-danger shrink-0 max-sm:px-2 max-sm:gap-1" disabled={pickedBookings.length === 0} onClick={deletePicked}>
            <Trash size={16} /> <span>Delete{pickedBookings.length > 0 ? <span className="max-sm:hidden"> {pickedBookings.length}</span> : null}</span>
          </button>
        )}
        </div>
        <button
          type="button"
          className="btn btn-inverse btn-quiet shrink-0 max-sm:px-2"
          onClick={() => (pickedBookings.length === 0 ? toggleMouseTool() : stopSelecting())}
          title={pickedBookings.length === 0 ? 'Leave Select' : 'Let go of everything picked (or press Esc)'}
        >
          {pickedBookings.length === 0 ? 'Done' : <span>Unselect<span className="max-sm:hidden"> All</span></span>}
        </button>
        </>
      )}
    </div>
  ) : null;

  // The toolbar spans the whole width; below it the tool pane, the calendar and the booking panel all start on the same line.
  return (
    // The title row sits 16px under the navbar (the page's top padding), as far as the controls row sits under it.
    // md:-mb-2 halves the page padding under the grid (16 to 8px); the grid's reserve in RoomGrid is 8px smaller to match.
    <div className="space-y-4 upright:-mb-2 upright:space-y-2 md:-mb-2 short:-mb-1 short:space-y-2">
      <div className="@container">
        <CalendarToolbar
          view={view}
          date={date}
          span={span}
          store={viewStore}
          stamp={stamp}
          onToday={goToday}
          monthAligned={monthAligned}
          showDone={showDone}
          onToggleDone={() => setShowDone(!showDone)}
          onStep={(dir) => (monthAligned ? goMonth(dir) : set({ date: stepDate(view, view === 'timeline' ? addDays(date, viewStore.get().shift) : date, span, dir) }))}
          set={set}
          floorKeys={floorKeys}
          shownFloors={shownFloors}
          onToggleFloor={toggleFloor}
          onResetView={() => {
            setColScale(1);
            setHomeKey((k) => k + 1);
          }}
          wide={rail}
          phone={phone}
          summary={phone ? null : todaySummary}
          canTool={showGrid}
          quickHold={quickHold}
          drawing={drawing}
          touchSelect={touchSelect}
          hand={hand}
          onToggleMouse={toggleMouseTool}
          onToggleSelect={toggleSelectTool}
          onToggleHold={toggleHoldTool}
          onToggleHand={toggleHandTool}
          history={history}
          zoom={zoom}
          onZoom={(z) => setZoom(clampZoom(z))}
          onNew={!rail && blank ? () => (drawing ? stopDrawing() : startNew()) : undefined}
        />
      </div>

      {!wide && newOpen && blank && (
        <BookingSheet key={`new-${draftKey}`} {...blank} rooms={roomList} isBusy={isBusy} onSaved={reload} onClose={() => { setNewOpen(false); setPreview(null); setDrawn(null); }} />
      )}

      {failed && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger">
          Could not load the calendar: {failed.message}. Check the connection and try again.
          <button type="button" className="btn btn-sm" onClick={() => { rooms.reload(); bookings.reload(); }}>Retry</button>
        </p>
      )}

      <div className={`relative lg:grid lg:items-start lg:gap-4 ${grid}`}>
        {rail && roomList.length > 0 && (
          <ToolRail
            canTool={showGrid}
            quickHold={quickHold}
            drawing={drawing}
            hand={hand}
            touch={!wide}
            touchSelect={touchSelect}
            history={history}
            onToggleMouse={toggleMouseTool}
            onToggleSelect={toggleSelectTool}
            onToggleHold={toggleHoldTool}
            onToggleHand={toggleHandTool}
            onHelp={() => setHelpOpen(true)}
            onNew={blank ? () => (drawing ? stopDrawing() : startNew()) : undefined}
          />
        )}

        {rail && roomList.length === 0 && (
          // Holds the tool column's place until the rooms arrive, so the calendar does not slide into it and sit at the wrong edge.
          <div aria-hidden="true" className={`h-60 rounded-lg ${rooms.loading || !rooms.data ? 'skeleton' : ''}`} />
        )}

        <div className="@container relative min-w-0 space-y-2 outline-none" tabIndex={-1} onKeyDown={onCalendarKey}>
          <div ref={viewBox} className="overflow-x-clip">
          {rooms.loading || !rooms.data ? (
            <GridSkeleton />
          ) : roomList.length === 0 ? (
            <p className="rounded-lg border border-line bg-surface p-8 text-center text-base text-muted">No rooms yet. Add rooms in the database to start booking.</p>
          ) : (
            <div key={view} className={`animate-settle ${bookings.loading ? 'opacity-70 transition-opacity' : 'transition-opacity'}`}>
              {showGrid && (
                <RoomGrid
                  key={`${view}-${shownFloors.join('')}`}
                  orientation={view === 'timeline' ? 'rows' : 'cols'}
                  rooms={visibleRooms}
                  days={view === 'timeline' ? range(addDays(date, -lead), lead + timelineDays) : range(monthStart(date), daysInMonth(date))}
                lead={lead}
                anchorDate={date}
                  visibleDays={view === 'timeline' ? span : undefined}
                  viewStore={viewStore}
                  apiRef={gridApi}
                  lineDay={mouse ? lineDay : null}
                  onLineDay={mouse ? setLineDay : undefined}
                  expectRef={expectSaved}
                  phone={phone}
                  back={back}
                  onNeedMore={view === 'timeline' && timelineDays < 366 ? () => setWindows((w) => w + 1) : undefined}
                  bookings={bookingList}
                  onCreate={(range, opts) => { if (phone) return; if (drawing) return drawStay(range); placeHold(range, opts); if (!wide) setQuickHold(false); }} // a phone never creates on the grid: bookings and holds only through the form
                  onOpen={openEdit}
                  onDelete={removeBooking}
                  onToggleRoom={phone ? undefined : drawing ? toggleDrawRoom : isHoldOpen ? toggleRoom : undefined} // a phone never adds rooms from the grid
                  zoom={zoom}
                  holdEnabled={!phone && (quickHold || drawing)}
                  drawing={drawing}
                  extraReserve={(drawing || quickHold || touchSelect || hand ? 60 : 0) + (rail && !selecting ? -46 : 0)} // with the tool column the bar under the grid is gone
                  onRemoveDraft={removeGhost}
                  pan={hand}
                widthScale={colScale}
                homeKey={homeKey}
                onWidthScale={setColScale}
                  hideDone={!showDone}
                  isBusy={isBusy}
                  pending={pending}
                  onPending={holdPending}
                  onBlank={clearAll}
                  spot={spot}
                  linkedFor={linkedFor}
                  picked={picked}
                  onPick={setPicked}
                  tapToPick={touchSelect}
                  touchUi={!wide}
                  onZoom={(z) => setZoom(clampZoom(z))}
                  onView={openEdit}
                  preview={preview}
                  activeIds={panelBooking ? new Set((group ?? [panelBooking]).map((b) => b.id)) : undefined}
                  activeRoomIds={drawing ? (preview?.stays ?? []).flatMap((s) => s.roomIds) : panelBooking ? (group ?? [panelBooking]).map((b) => b.room_id) : undefined}
                  onOpenGroup={openGroup}
                />
              )}
              {/* Occupancy and Day do not scroll sideways, so they make room for the open panel instead of sliding under it. */}
              {!showGrid && (
                <div className={wide && formOpen ? 'mr-[19.5rem]' : undefined}>
                  {view === 'calendar' && (
                    <OccupancyMonth date={date} rooms={visibleRooms} bookings={visibleBookings} onPickDay={(d) => set({ view: 'day', date: d })} onDate={(d) => set({ date: d })} />
                  )}
                  {view === 'day' && <DayView date={date} rooms={visibleRooms} bookings={visibleBookings} onOpen={openEdit} onCreate={phone ? undefined : placeHold} onDate={(d) => set({ date: d })} />}
                </div>
              )}
            </div>
          )}

          </div>

          <div className={wide && formOpen ? 'mr-[19.5rem] space-y-2' : 'space-y-2'}>{/* the open booking panel covers the right 19.5rem of this row */}
          {/* Select mode is the one mode whose banner comes and goes while you work (dragging a box picks and drops bookings many times
              a second), so it has no fade and no exit: the banner and the picked strip swap in one fixed 56px slot, and nothing moves. */}
          {showGrid && roomList.length > 0 && selectOnly && pickedBookings.length === 0 && (
            <ModeBanner still mode="select" touch={!wide} onExit={toggleMouseTool} />
          )}
          <Presence show={showGrid && roomList.length > 0 && (drawing || quickHold || hand)}>
            <ModeBanner
              mode={drawing ? 'draw' : quickHold ? 'reserve' : touchSelect ? 'select' : 'hand'}
              touch={!wide}
              onExit={drawing ? dropDraft : toggleMouseTool} // Cancel in New Booking ends drawing AND empties the form: one press, not two
              onSkip={drawing && !wide ? () => { setDrawing(false); setNewOpen(true); } : undefined}
            />
          </Presence>
          {showGrid && roomList.length > 0 && (rail || phone ? selectionStrip : <ZoomBar tool={drawing ? 'draw' : quickHold ? 'pencil' : touchSelect ? 'select' : hand ? 'hand' : 'mouse'} touch={!wide} strip={selectionStrip} onHelp={() => setHelpOpen(true)} />)}
          </div>
        </div>

        <BookingPanel
          renderSide={() => <PinnedBookings except={panel?.booking?.id} />}
          wide={wide}
          formOpen={formOpen}
          onToggle={(open) => { if (!open) setPending(null); setFormOpen(open); }} // folding the panel hides its Save, so it also drops the unsaved change
          panel={panel}
          setPanel={setPanel}
          panelBooking={panelBooking}
          group={group}
          mates={fullGroup}
          groupCount={groupCount}
          onShowGroup={showGroup}
          rooms={roomList}
          isBusy={isBusy}
          blank={blank}
          onSaved={reload}
          onRemove={removeMany}
          onConfirm={(b) => confirmHold(b, { grouped: Boolean(group) })}
          onPutOnHold={(b) => putOnHold(b, { grouped: Boolean(group) })}
          closePanel={closePanel}
          selection={selection}
          onOpenFromSelection={(b) => { setViewPicked(false); openEdit(b); }}
          onConfirmAll={confirmPicked}
          onEditMany={editPicked}
          onPreview={setPreview}
          onHoldAll={holdPicked}
          onDeleteAll={deletePicked}
          onCloseSelection={() => setViewPicked(false)}
          pending={pending}
          onSavePending={savePending}
          onCancelPending={() => setPending(null)}
          editSelection={editSelection}
          onEditSelection={setEditSelection}
          onUnpick={(b) => setPicked((p) => { const next = new Set(p); next.delete(b.id); return next; })}
          onSaveNames={saveNames}
        />
      </div>
      {helpOpen && <HelpGuide onClose={() => setHelpOpen(false)} />}
    </div>
  );
}

// Loading looks like the calendar it will become (the Timeline: rooms down the side, days across the top, a few stays drawn
// in), so nothing jumps when the data arrives. It is still, with no shimmer.
const SKELETON_STAYS = { 1: [[3, 5]], 3: [[0, 3]], 5: [[8, 4]], 7: [[2, 6]], 9: [[10, 3]], 11: [[5, 4]], 13: [[1, 3]], 15: [[9, 5]] };
function GridSkeleton() {
  const days = 14;
  const rooms = 18;
  return (
    <div className="rounded-lg border border-line bg-surface" aria-busy="true" aria-label="Loading calendar…">
      <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${days}, minmax(0, 1fr))`, gridTemplateRows: `2.5rem repeat(${rooms}, 1.5rem)` }}>
        <div />
        {Array.from({ length: days }, (_, i) => <div key={i} className="m-1 skeleton rounded-md" />)}
        {Array.from({ length: rooms }, (_, r) => (
          <div key={r} className="contents">
            <div className="m-0.5 skeleton rounded-md" />
            {Array.from({ length: days }, (_, c) => {
              const stay = (SKELETON_STAYS[r] ?? []).find(([col, len]) => c >= col && c < col + len);
              return <div key={c} className={`m-0.5 rounded-md ${stay ? 'skeleton' : 'bg-surface-2/40'}`} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// The whole page before it is ready, in the shape of the real one: title row, view row, the tool column, the calendar and the
// right column (the Today panel on wide screens).
function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading calendar…">
      <div className="flex flex-wrap items-center gap-2">
        {[9, 16, 9, 24].map((w, i) => <div key={i} className="h-9 rounded-lg skeleton" style={{ width: `${w * 4}px` }} />)}
        <div className="h-8 w-56 rounded-lg skeleton" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[28, 20, 32, 20, 12, 16, 16, 20].map((w, i) => <div key={i} className="h-8 rounded-lg skeleton" style={{ width: `${w * 4}px` }} />)}
      </div>
      <div className="flex gap-4">
        <div className="hidden h-[26rem] w-[4.5rem] rounded-lg skeleton lg:block" />
        <div className="min-w-0 flex-1">
          <GridSkeleton />
        </div>
        <div className="hidden h-44 w-11 rounded-lg skeleton lg:block" />
      </div>
    </div>
  );
}

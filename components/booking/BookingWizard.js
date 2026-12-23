import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import CompanyPicker from '../CompanyPicker';
import DateField from '../DateField';
import { ArrowRight, CaretDown, WarningCircle, Baby, Bed, Buildings, CalendarBlank, Palette, Suitcase, Tag, User, Users, Plus, X, Megaphone, Note, Receipt, CheckCircle, Clock } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import FieldLabel from '../FieldLabel';
import GuestPicker from '../GuestPicker';
import DateRangePicker from '../DateRangePicker';
import { formatTime } from '../TimeSelect';
import StatusBadge from '../StatusBadge';
import Count from '../Count';
import DrawCheck from '../DrawCheck';
import TextMorph from '../TextMorph';
import RollNumber from '../RollNumber';
import { useSettings } from '../SettingsProvider';
import RoomPicker from './RoomPicker';
import StatusPicker from './StatusPicker';
import ColorPicker from './ColorPicker';
import { Card, Moment, MomentPair, Stepper } from './formParts';
import MoreOptions from './MoreOptions';
import FoldSection, { FoldGroup } from './FoldSection';
import { FooterMessage } from './FormFooter';
import { RATE_PLANS } from './bookingOptions';
import { clearBookingDraft, useBookingForm } from './useBookingForm';
import { resolveColor, roomShade, statusColor } from '../../lib/colors';
import { addDays, diffDays, fmtShort, nightsLabel } from '../../lib/dates';

const STEPS = ['Guest', 'Room', 'Review']; // never "Confirm": only the button that saves says that

// What each step asks.
const ASKS = ['Who is staying?', 'Which room, and which days?', 'Check and confirm'];

// One room of the booking as a single quiet line: its number and its nights, with a caret that opens the check-in and check-out (dates and
// times). A booking of one room starts open; with several rooms they start closed, so the card stays short enough to read at a glance.
function StayLine({ room, checkIn, checkOut, inTime, outTime, defaultOpen = false }) {
  const { settings } = useSettings();
  const shade = roomShade({ number: room }, settings);
  const chip = (
    <span aria-label={`Room ${room}`} className="rounded-md px-2 py-0.5 font-mono text-base font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>
      {room}
    </span>
  );
  // A new booking starts with no days chosen: say so instead of trying to write a date that is not there.
  if (!checkIn || !checkOut) {
    return (
      <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-3 text-base">
        {chip}
        <span className="text-muted">No days chosen yet</span>
      </li>
    );
  }
  return (
    <li className="text-base">
      <details className="group" open={defaultOpen}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
          {chip}
          <span className="flex items-center gap-3">
            <Count kind="nights" n={diffDays(checkIn, checkOut)} />
            <CaretDown size={18} aria-hidden="true" className="text-muted transition-transform duration-200 group-open:rotate-180" />
          </span>
        </summary>
        <div className="grid grid-cols-2 gap-3 border-t border-line px-3 pb-3 pt-3">
          <div className="min-w-0">
            <p className="text-[0.9375rem] text-muted">Check-in</p>
            <p className="font-semibold">{fmtShort(checkIn)}</p>
            {inTime && <p className="font-mono text-[0.9375rem] text-muted">{formatTime(inTime)}</p>}
          </div>
          <div className="min-w-0">
            <p className="text-[0.9375rem] text-muted">Check-out</p>
            <p className="font-semibold text-danger">{fmtShort(checkOut)}</p>
            {outTime && <p className="font-mono text-[0.9375rem] text-muted">{formatTime(outTime)}</p>}
          </div>
        </div>
      </details>
    </li>
  );
}

// The three steps as a bar: tap any to jump there. A finished step's number becomes a drawn check and the line after it fills; a step
// you have moved past without filling it in shows a red exclamation mark in place of its number.
function StepList({ step, done, seen, onGo }) {
  return (
    <ol className="flex w-full items-center" aria-label="Booking steps">
      {STEPS.map((name, i) => {
        const current = i === step;
        const missing = done[i] === false && step > i; // only once you have moved on without filling it in
        const ticked = done[i] && !current && seen.includes(i); // a default is not a finished step until it has been looked at
        return (
          <li key={name} className={`flex items-center ${i < STEPS.length - 1 ? 'flex-1' : ''}`}>
            <button type="button" onClick={() => onGo(i)} aria-current={current ? 'step' : undefined} className="press-row flex min-h-12 shrink-0 items-center gap-2 rounded-lg px-1 text-base">
              {missing ? (
                <WarningCircle size={24} weight="fill" className="shrink-0 text-danger" />
              ) : (
                <span className={`grid size-6 place-items-center rounded-sm text-sm font-semibold ${current ? 'bg-bar text-on-ink' : ticked ? 'bg-accent-soft text-accent-text' : 'bg-tint text-ink'}`}>
                  {ticked ? <DrawCheck size={16} /> : i + 1}
                </span>
              )}
              <span className={current ? 'font-semibold' : ''}>{name}</span>
              {ticked && <span className="sr-only">(done)</span>}
              {missing && <span className="sr-only">(not filled in)</span>}
            </button>
            {i < STEPS.length - 1 && (
              <span aria-hidden="true" className="relative mx-1 h-0.5 min-w-2 flex-1 bg-line">
                <span className={`absolute inset-0 origin-left bg-accent transition-transform duration-250 ease-(--ease-in-out) motion-reduce:transition-none ${done[i] && seen.includes(i) && step > i ? 'scale-x-100' : 'scale-x-0'}`} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/*
  A new booking in three steps: 1) the guest, 2) rooms and dates, 3) the rest of the options and a final box with every
  detail to check before confirming. Steps can be filled in any order (tap a step at the top, or use Back and Next);
  everything is checked on Confirm, and a step not filled in shows an exclamation mark instead of its number. All three steps stay mounted (hidden when not current), so nothing typed is lost
  when you go back. After a save the wizard starts over (a new key) unless the caller closes it.
  Props: see useBookingForm, plus rooms and onCancel.
*/
// Clear also throws the saved draft away, or the old guest, rooms and days would come straight back.
export default function BookingWizard({ onDone, ...props }) {
  const [round, setRound] = useState(0);
  const restart = () => setRound((n) => n + 1);
  // After a save the form is emptied only once the sheet has slid away, so a blank form never shows on the way out.
  return <Steps key={round} {...props} onClear={() => { clearBookingDraft(); onDone?.(); restart(); }} onDone={() => { onDone?.(); setTimeout(restart, 250); }} />;
}

function Steps({ rooms, onCancel, onClear, onPreview, drawn, ...rest }) {
  const f = useBookingForm(rest);
  const { settings } = useSettings();
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0); // furthest step seen: the ghost stays on the calendar once the dates step was reached

  const guest = f.guestChoice?.guest ?? f.guestChoice?.newGuest ?? null;
  const takenRoom = f.roomIds.map((id) => rooms.find((r) => r.id === id)).find((r) => r && f.roomTaken(r.id));
  // A booking needs a guest who is chosen from the list or filled in as new: words left in the search box are not one (Confirm would
  // refuse them). A hold can go on a typed name, a label or a company.
  const typed = f.typedGuest.trim();
  const guestProblem = f.guestChoice || (f.isHold && (typed || f.label.trim() || f.organization.trim())) ? ''
    : typed ? 'Choose the guest in the list, or add them as new (step 1).' : 'Please type the guest’s name first (step 1).';
  const stayProblem =
    f.roomIds.length === 0 ? 'Please tap at least one room (step 2).'
    : !f.checkIn || !f.checkOut ? 'Please pick the check-in day and the check-out day (step 2).'
    : f.nights < 1 ? 'The day they leave must come after the day they arrive (step 2).'
    : takenRoom ? `Room ${takenRoom.number} is already booked on those days. Please choose another room or other days (step 2).` : '';
  // Further stays: none may fall on nights that are already booked, or on nights of another stay in this same booking.
  const extraProblem = (() => {
    const seen = new Set();
    const nightsOf = (s) => { const out = []; for (let d = s.checkIn; d < s.checkOut; d = addDays(d, 1)) out.push(d); return out; };
    for (const id of f.roomIds) for (const d of nightsOf({ checkIn: f.checkIn, checkOut: f.checkOut })) seen.add(`${id}|${d}`);
    for (const s of f.extraStays) {
      for (const id of s.roomIds) {
        const number = rooms.find((r) => r.id === id)?.number;
        for (const d of nightsOf(s)) {
          if (rest.isBusy?.(id, d) || seen.has(`${id}|${d}`)) return `Room ${number} is already booked on ${fmtShort(d)}. Remove that stay or choose other days (step 2).`;
          seen.add(`${id}|${d}`);
        }
      }
    }
    return '';
  })();
  const done = [!guestProblem, !stayProblem && !extraProblem, null]; // null: nothing is required on step 3
  // Next pressed too early, or Confirm with something missing: the message by the button, a red edge on what is missing, and the
  // focus moved there. Pressing Next a second time goes on anyway (the steps can be filled in any order).
  const [hint, setHint] = useState('');
  const [asked, setAsked] = useState(0); // a new number for each time the person is pointed at something
  const [options, setOptions] = useState(null); // the folded "Company and colour": null follows whether anything is in it
  const form = useRef(null);
  const [seen, setSeen] = useState([0]); // the steps that have been on screen
  useEffect(() => setSeen((list) => (list.includes(step) ? list : [...list, step])), [step]);
  // A draft brought back after leaving the page already has its rooms and days: show them on the calendar again.
  useEffect(() => {
    if (f.roomIds.length && f.checkIn && f.checkOut) setReached((r) => Math.max(r, 1));
  }, [f.roomIds.length, f.checkIn, f.checkOut]);
  const go = (i) => { setHint(''); setStep(i); setReached((r) => Math.max(r, i)); };
  // What is drawn on the calendar while New Booking is on. The first stay fills in the rooms and days. Another stay for the
  // same days adds its rooms; one for other days becomes a further stay in the same booking (listed in step 2, each editable, with an X).
  // A clicked room number toggles that room. Everything is saved together under one guest.
  const drew = useRef(false);
  useEffect(() => {
    if (!drawn) return;
    if (drawn.remove) {
      const { roomId, checkIn, checkOut } = drawn.remove;
      if (checkIn === f.checkIn && checkOut === f.checkOut) {
        if (f.roomIds.length > 1) f.setRoomIds((ids) => ids.filter((x) => x !== roomId));
        else if (f.extraStays.length) {
          const [first, ...rest] = f.extraStays; // the first further stay becomes the main one
          f.setRoomIds(first.roomIds);
          f.setDates(first.checkIn, first.checkOut);
          f.setExtraStays(rest);
        }
        return;
      }
      return f.setExtraStays((list) => list
        .map((s) => (s.checkIn === checkIn && s.checkOut === checkOut ? { ...s, roomIds: s.roomIds.filter((x) => x !== roomId) } : s))
        .filter((s) => s.roomIds.length));
    }
    if (drawn.toggle) return f.toggleRoom(drawn.toggle);
    setReached((r) => Math.max(r, 1));
    if (!drew.current) {
      drew.current = true;
      f.setRoomIds(drawn.roomIds);
      f.setDates(drawn.checkIn, drawn.checkOut);
      return;
    }
    if (drawn.checkIn === f.checkIn && drawn.checkOut === f.checkOut) {
      f.setRoomIds((ids) => [...new Set([...ids, ...drawn.roomIds])]);
      return;
    }
    f.setExtraStays((list) => {
      const fresh = drawn.roomIds
        .filter((id) => !list.some((x) => x.roomIds[0] === id && x.checkIn === drawn.checkIn && x.checkOut === drawn.checkOut))
        .map((id) => ({ roomIds: [id], checkIn: drawn.checkIn, checkOut: drawn.checkOut }));
      return [...list, ...fresh];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn?.n]);
  // Room by room: every room of the booking can have its own days. The calendar edits the room chosen above it.
  const nightsIn = (x) => { const out = []; for (let d = x.checkIn; d < x.checkOut; d = addDays(d, 1)) out.push(d); return out; };
  const allIds = [...new Set([...f.roomIds, ...f.extraStays.map((x) => x.roomIds[0])])];
  const [chosenRoom, setChosenRoom] = useState(null);
  const activeId = allIds.includes(chosenRoom) ? chosenRoom : allIds[0];
  // With several rooms, the days and times apply to ALL of them (a group booking) until one room is picked to differ.
  const forAll = allIds.length > 1 && !allIds.includes(chosenRoom);
  const activeExtra = forAll || f.roomIds.includes(activeId) ? null : f.extraStays.find((x) => x.roomIds[0] === activeId) ?? null;
  const activeStay = activeExtra ?? { checkIn: f.checkIn, checkOut: f.checkOut };
  // Each room has its own arrival and leaving time too; a further stay with none of its own uses the first stay's.
  const timeIn = activeExtra ? activeExtra.checkInTime ?? f.checkInTime : f.checkInTime;
  const timeOut = activeExtra ? activeExtra.checkOutTime ?? f.checkOutTime : f.checkOutTime;
  const numberOf = (id) => rooms.find((r) => r.id === id)?.number ?? '?';
  // The days of one room. A room that shared the first stay's days moves out into its own stay when its days change.
  const setRoomDates = (id, a, b) => {
    if (forAll) {
      f.setDates(a, b);
      return f.setExtraStays((list) => list.map((x) => ({ ...x, checkIn: a, checkOut: b })));
    }
    if (allIds.length === 0) return f.setDates(a, b); // no room chosen yet: these are just the days
    if (f.roomIds.includes(id)) {
      if (f.roomIds.length === 1) return f.setDates(a, b);
      if (a === f.checkIn && b === f.checkOut) return;
      f.setRoomIds((ids) => ids.filter((x) => x !== id));
      return f.setExtraStays((list) => [...list, { roomIds: [id], checkIn: a, checkOut: b, checkInTime: f.checkInTime, checkOutTime: f.checkOutTime }]);
    }
    f.setExtraStays((list) => list.map((x) => (x.roomIds[0] === id ? { ...x, checkIn: a, checkOut: b } : x)));
  };
  // The arrival or leaving time of one room: { checkInTime } or { checkOutTime }. Like the days, it moves the room out of
  // a shared stay when it differs.
  const setRoomTimes = (id, change) => {
    if (forAll) {
      if ('checkInTime' in change) f.setCheckInTime(change.checkInTime);
      else f.setCheckOutTime(change.checkOutTime);
      return f.setExtraStays((list) => list.map((x) => ({ ...x, ...change })));
    }
    if (allIds.length === 0) return 'checkInTime' in change ? f.setCheckInTime(change.checkInTime) : f.setCheckOutTime(change.checkOutTime);
    if (f.roomIds.includes(id)) {
      if (f.roomIds.length === 1) return 'checkInTime' in change ? f.setCheckInTime(change.checkInTime) : f.setCheckOutTime(change.checkOutTime);
      f.setRoomIds((ids) => ids.filter((x) => x !== id));
      return f.setExtraStays((list) => [...list, { roomIds: [id], checkIn: f.checkIn, checkOut: f.checkOut, checkInTime: f.checkInTime, checkOutTime: f.checkOutTime, ...change }]);
    }
    f.setExtraStays((list) => list.map((x) => (x.roomIds[0] === id ? { ...x, ...change } : x)));
  };
  // Tapping a room adds it (with the days of the room being edited) or takes it out of the booking.
  const toggleAny = (id) => {
    if (allIds.length === 0) {
      f.setRoomIds([id]);
      return setChosenRoom(id);
    }
    if (!allIds.includes(id)) {
      if (forAll || f.roomIds.includes(activeId)) f.setRoomIds((ids) => [...ids, id]);
      else f.setExtraStays((list) => [...list, { roomIds: [id], checkIn: activeStay.checkIn, checkOut: activeStay.checkOut }]);
      if (allIds.length === 1) setChosenRoom(null); // two rooms now: the days are for both
      return;
    }
    if (allIds.length === 1) return;
    if (f.roomIds.includes(id)) {
      if (f.roomIds.length > 1) f.setRoomIds((ids) => ids.filter((x) => x !== id));
      else {
        const [first, ...rest] = f.extraStays; // the first further stay becomes the main one
        f.setRoomIds(first.roomIds);
        f.setDates(first.checkIn, first.checkOut);
        f.setExtraStays(rest);
      }
    } else f.setExtraStays((list) => list.filter((x) => x.roomIds[0] !== id));
  };
  const busyFor = (id, from, to) => nightsIn({ checkIn: from, checkOut: to }).some((d) => rest.isBusy?.(id, d));
  const activeTaken = (id) => busyFor(id, activeStay.checkIn, activeStay.checkOut);
  const roomsOf = (ids) => ids.map((id) => rooms.find((r) => r.id === id)?.number).filter(Boolean).sort().join(', ');
  const extraRooms = f.extraStays.reduce((total, s) => total + s.roomIds.length, 0);

  // Confirm checks every step and jumps to the first one that is not filled in.
  const point = (at, text) => { setHint(text); setStep(at); setAsked((n) => n + 1); };
  const confirm = () => {
    if (guestProblem) return point(0, guestProblem);
    if (stayProblem || extraProblem) return point(1, stayProblem || extraProblem);
    setHint('');
    f.submit(false);
  };
  const stepProblem = [guestProblem, stayProblem || extraProblem, ''][step];
  const next = () => {
    if (stepProblem && hint !== stepProblem) return point(step, stepProblem);
    go(step + 1);
  };
  const need = !hint || !stepProblem ? null : step === 0 ? 'guest' : f.roomIds.length === 0 ? 'rooms' : 'days';
  const needEdge = (what) => (need === what ? 'rounded-lg outline-2 outline-offset-2 outline-danger' : '');
  useEffect(() => {
    if (!asked) return;
    const box = form.current?.querySelector(`[data-need="${need}"]`);
    if (!box) return;
    const target = box.querySelector(need === 'days' ? 'button[aria-pressed]' : 'input, button:not([aria-disabled])');
    box.scrollIntoView({ block: 'center' });
    target?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  // The next step slides in from the side you are going to, and starts at its top.
  const shown = useRef(0);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = step;
    if (from === step) return;
    form.current?.closest('[data-scroll-body]')?.scrollTo({ top: 0 });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    form.current?.querySelector(`[data-step="${step}"]`)?.animate(
      [{ opacity: 0, translate: still ? '0' : `${step > from ? 24 : -24}px 0` }, { opacity: 1, translate: '0' }],
      { duration: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }, [step]);

  const tone = resolveColor(f.color) ?? resolveColor(guest?.color) ?? statusColor(f.status, settings);
  const roomNumbers = f.roomIds.map((id) => rooms.find((r) => r.id === id)?.number).filter(Boolean).sort();
  const times = [f.checkInTime && `in ${formatTime(f.checkInTime)}`, f.checkOutTime && `out ${formatTime(f.checkOutTime)}`].filter(Boolean);
  const guestName = guest?.name ?? (f.typedGuest.trim() || null);
  const ratePlan = RATE_PLANS.find(([v]) => v === f.ratePlan)?.[1] ?? f.ratePlan;
  // Ghost of this booking on the main calendar once the rooms and dates step has been reached.
  const previewKey = `${f.extraStays.map((s) => `${s.roomIds.join('.')}@${s.checkIn}@${s.checkOut}`).join(';')}#${f.roomIds.join(',')}|${f.checkIn}|${f.checkOut}|${f.checkInTime}|${f.checkOutTime}|${tone.border}|${guestName ?? ''}`;
  useEffect(() => {
    if (!onPreview) return;
    onPreview(reached >= 1 && f.nights >= 1 ? { stays: [{ roomIds: f.roomIds, checkIn: f.checkIn, checkOut: f.checkOut }, ...f.extraStays], roomIds: f.roomIds, checkIn: f.checkIn, checkOut: f.checkOut, checkInTime: f.checkInTime, checkOutTime: f.checkOutTime, tone, name: guestName } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reached, previewKey]);
  useEffect(() => () => onPreview?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const totalRooms = f.roomIds.length + extraRooms;
  // The card's basics: everyone staying, and the nights of every room added up.
  const totalNights = allIds.reduce((sum, id) => {
    const own = f.extraStays.find((x) => x.roomIds[0] === id);
    const a = own?.checkIn ?? f.checkIn;
    const b = own?.checkOut ?? f.checkOut;
    return sum + (a && b ? Math.max(0, diffDays(a, b)) : 0);
  }, 0);
  const totalGuests = (Number(f.adults) || 0) + (Number(f.children) || 0);
  const confirmLabel = f.isHold ? 'Place Hold' : totalRooms > 1 ? `Confirm ${totalRooms} Rooms` : 'Confirm Booking';

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 2) next();
        else confirm();
      }}
      className="form-area flex flex-1 flex-col gap-6"
    >
      <div data-rubber className="flex flex-col gap-6">
      <StepList step={step} done={done} seen={seen} onGo={go} />

      {/* Only the first step asks in words: on the others the cards already say it, so the question is for screen readers. */}
      <h2 className={step === 0 ? 't-title' : 'sr-only'}>{ASKS[step]}</h2>

      {/* Step 1: who is staying and how many. What is rarely needed waits under one row. */}
      <div data-step="0" className={`space-y-4 ${step === 0 ? '' : 'hidden'}`}>
        <div data-need="guest" className={needEdge('guest')}>
          <div className="card">
            <GuestPicker key={f.restoredGuest ? 'draft' : 'blank'} initial={f.initialGuest} restore={f.restoredGuest} onChange={f.setGuestChoice} onQuery={f.setTypedGuest} />
          </div>
          {hint && guestProblem && <p role="alert" className="mt-2 px-1 text-base font-semibold text-danger">{guestProblem}</p>}
        </div>
        <Card icon={Users} title="How many people?">
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            <Stepper icon={Users} label="Adults" value={f.adults} min={1} onChange={f.setAdults} />
            <Stepper icon={Baby} label="Children" value={f.children} onChange={f.setChildren} />
          </div>
        </Card>
        <FoldGroup>
          <FoldSection
            id="b-extra"
            icon={Buildings}
            title="Company and colour"
            summary={f.organization.trim() || 'Optional'}
            open={options ?? Boolean(f.organization.trim() || f.color)}
            onToggle={() => setOptions((o) => !(o ?? Boolean(f.organization.trim() || f.color)))}
          >
            <div>
              <FieldLabel as="span">Company or group</FieldLabel>
              <CompanyPicker value={f.organization} onChange={f.editOrganization} companies={f.companies} />
            </div>
            <ColorPicker id="b-color-label" label="Colour on the calendar" color={f.color} onChange={f.setColor} />
          </FoldSection>
        </FoldGroup>
      </div>

      {/* Step 2: rooms, dates and times. */}
      <div data-step="1" className={`space-y-4 ${step === 1 ? '' : 'hidden'}`}>
        <div data-need="rooms" className={needEdge('rooms')}>
          <Card icon={Bed} title={allIds.length > 1 ? `Rooms (${allIds.length} chosen)` : 'Room'}>
            <RoomPicker rooms={rooms} roomIds={allIds} roomTaken={activeTaken} onToggle={toggleAny} />
            {allIds.length > 0 && (
              <p className="animate-fade text-base text-muted" aria-live="polite">
                <RollNumber value={allIds.length} /> {allIds.length === 1 ? 'room' : 'rooms'}
                {totalNights > 0 && <>, <RollNumber value={totalNights} /> {totalNights === 1 ? 'night' : allIds.length > 1 ? 'room nights' : 'nights'}</>}
              </p>
            )}
          </Card>
        </div>
        <div data-need="days" className={needEdge('days')}>
        <Card icon={CalendarBlank} title="Days">
          {allIds.length > 1 && (
            <div role="group" aria-label="Choose the room these days are for" className="space-y-1">
              <p className="text-base font-medium">Days for</p>
              <div className="flex flex-wrap gap-1">
                <button type="button" aria-pressed={forAll} onClick={() => setChosenRoom('all')} className={`btn px-3 font-semibold ${forAll ? 'btn-on' : ''}`}>
                  All rooms
                </button>
                {allIds.map((id) => {
                  const shade = roomShade({ number: numberOf(id) }, settings); // the room's floor colour, as on the calendar
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={!forAll && id === activeId}
                      onClick={() => setChosenRoom(id)}
                      aria-label={`Room ${numberOf(id)}`}
                      className="btn w-20 px-0 font-mono font-semibold transition-colors duration-150 ease-[ease]"
                      style={!forAll && id === activeId ? shade.chosen : { backgroundColor: shade.fill, borderColor: shade.edge }}
                    >
                      {numberOf(id)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <DateRangePicker
            checkIn={activeStay.checkIn}
            checkOut={activeStay.checkOut}
            onChange={(a, b) => setRoomDates(activeId, a, b)}
            isBusy={(d) => (forAll ? allIds : [activeId]).some((id) => rest.isBusy?.(id, d))}
          />
        </Card>
        </div>
        <div>
          {allIds.length > 1 && <p className="mb-1 text-base font-medium">{forAll ? 'Times for all rooms' : `Times for Room ${numberOf(activeId)}`}</p>}
          <MomentPair>
            <Moment icon={CheckInIcon} tone="text-ok-text" label="Check-in" id="b-in" time={timeIn} onTime={(v) => setRoomTimes(activeId, { checkInTime: v })} />
            <Moment icon={CheckOutIcon} tone="text-danger" label="Check-out" id="b-out" time={timeOut} onTime={(v) => setRoomTimes(activeId, { checkOutTime: v })} />
          </MomentPair>
        </div>
        {f.nights >= 3 && (f.away ? (
          <Card icon={Suitcase} title="Going away for a few days?">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="away-from" className="label">They leave on</label>
                    <DateField id="away-from" className="font-semibold" value={f.away.from} min={addDays(f.checkIn, 1)} max={addDays(f.checkOut, -2)} onChange={(v) => v && f.setAway({ from: v, to: f.away.to > v ? f.away.to : addDays(v, 1) })} />
                  </div>
                  <div>
                    <label htmlFor="away-to" className="label">They come back on</label>
                    <DateField id="away-to" align="right" className="font-semibold" value={f.away.to} min={addDays(f.away.from, 1)} max={addDays(f.checkOut, -1)} onChange={(v) => v && f.setAway({ ...f.away, to: v })} />
                  </div>
                </div>
            <button type="button" className="btn btn-quiet w-full" onClick={() => f.setAway(null)}>
              No Break
            </button>
          </Card>
        ) : (
          <button type="button" className="btn w-full" onClick={() => f.setAway({ from: addDays(f.checkIn, 1), to: addDays(f.checkIn, 2) })}>
            <Plus className="ico-turn" size={18} aria-hidden="true" /> Add a Break
          </button>
        ))}
      </div>

      {/* Step 3: the card to check, first and largest; below it confirm or hold (the card and the main button change with it), then the rest. */}
      <div data-step="2" className={`space-y-4 ${step === 2 ? '' : 'hidden'}`}>
        <section aria-label="Booking summary" className="space-y-4 rounded-lg border p-4" style={{ backgroundColor: tone.soft ?? tone.bg, borderColor: tone.border }}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="t-title break-words">{guestName ?? 'No guest yet'}</h3>
              {(guest?.phone || guest?.email) && <p className="mt-0.5 break-words text-base text-muted">{[guest.phone, guest.email].filter(Boolean).join(', ')}</p>}
            </div>
            <StatusBadge status={f.status} />
          </div>

          <div className="flex items-center gap-6 text-base font-semibold">
            <Count kind="guests" n={totalGuests} size={18} weight="bold" title={`${f.adults} ${Number(f.adults) === 1 ? 'adult' : 'adults'}${Number(f.children) > 0 ? `, ${f.children} ${Number(f.children) === 1 ? 'child' : 'children'}` : ''}`} />
            <Count kind="nights" n={totalNights} size={18} weight="bold" title={allIds.length > 1 ? `${totalNights} room-nights over ${allIds.length} rooms` : undefined} />
          </div>

          <div>
            <ul className="divide-y divide-line">
              {allIds.map((id) => rooms.find((r) => r.id === id)?.number).filter(Boolean).sort().map((number) => {
                const own = f.extraStays.find((x) => x.roomIds[0] === rooms.find((r) => r.number === number)?.id);
                return (
                  <StayLine
                    key={number}
                    room={number}
                    checkIn={own?.checkIn ?? f.checkIn}
                    checkOut={own?.checkOut ?? f.checkOut}
                    inTime={own ? own.checkInTime ?? f.checkInTime : f.checkInTime}
                    outTime={own ? own.checkOutTime ?? f.checkOutTime : f.checkOutTime}
                    defaultOpen={allIds.length === 1}
                  />
                );
              })}
            </ul>
            {f.away && <p className="mt-2 text-base">Away from <strong className="font-semibold">{fmtShort(f.away.from)}</strong>, back on <strong className="font-semibold">{fmtShort(f.away.to)}</strong> (saved as two stays)</p>}
          </div>

          {/* The rest, as one short line each, with the same small icons used elsewhere. */}
          <ul className="space-y-2 border-t border-[rgb(var(--edge-rgb)/0.1)] pt-3 text-base">
            <li className="flex items-center gap-2"><Megaphone size={18} aria-hidden="true" className="shrink-0 text-muted" />Booked via {f.channel}</li>
            <li className="flex items-center gap-2"><Receipt size={18} aria-hidden="true" className="shrink-0 text-muted" />{ratePlan}</li>
            {/* Its line is kept, unseen, when the booking is confirmed, so switching moves nothing. */}
            {f.label.trim() && <li className={`flex items-start gap-2 ${f.isHold ? '' : 'invisible'}`}><Tag size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" /><span className="min-w-0 break-words">{f.label.trim()}</span></li>}
            {f.organization.trim() && <li className="flex items-center gap-2"><Buildings size={18} aria-hidden="true" className="shrink-0 text-muted" /><span className="min-w-0 break-words">{f.organization.trim()}</span></li>}
            {f.notes.trim() && <li className="flex items-start gap-2"><Note size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" /><span className="min-w-0 break-words">{f.notes.trim()}</span></li>}
          </ul>
        </section>

        <StatusPicker value={f.status} onChange={f.setStatus} hideLabel only={['confirmed', 'on_hold']} name="Booking status" />
        <MoreOptions f={f} hideParty hideStatus hideColor holdLabel />
      </div>

      </div>

      <div className="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:pb-4">
        <FooterMessage>{f.error || (hint && step !== 0 && (guestProblem || stayProblem || extraProblem) ? hint : '')}</FooterMessage>
        <div className="flex gap-3">
          {step > 0 ? (
            <button type="button" className="btn btn-lg btn-quiet min-h-13" onClick={() => go(step - 1)} disabled={f.busy}>
              Back
            </button>
          ) : (
            <button type="button" className="btn btn-lg btn-quiet min-h-13" onClick={() => (onCancel ? onCancel() : onClear())} disabled={f.busy}>
              {onCancel ? 'Cancel' : 'Clear'}
            </button>
          )}
          {/* Different keys: with one shared button React would turn Next into a submit button mid-click and submit the form.
              Next stays a plain button until the step is filled in, then turns green. */}
          {step < 2 ? (
            <button key="next" type="button" className={`btn btn-lg min-h-13 flex-1 ${stepProblem ? '' : 'btn-primary'}`} onClick={next}>
              Next: {STEPS[step + 1]} <ArrowRight className="ico-right" size={18} aria-hidden="true" />
            </button>
          ) : (
            <button key="confirm" type="submit" className={`btn btn-lg ${f.isHold ? 'btn-hold-solid' : 'btn-primary'} min-h-13 flex-1 disabled:opacity-100`} disabled={f.busy} aria-busy={f.busy && !f.saved}>
              {f.saved ? <DrawCheck size={22} /> : f.busy ? null : f.isHold ? <Clock size={22} weight="fill" aria-hidden="true" /> : <CheckCircle size={22} weight="fill" aria-hidden="true" />}
              <TextMorph>{f.saved ? 'Saved' : f.busy ? 'Saving' : confirmLabel}</TextMorph>
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

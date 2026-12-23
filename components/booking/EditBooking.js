import { useEffect, useRef, useState } from 'react';
import CompanyPicker from '../CompanyPicker';
import { Check, Baby, Bed, Buildings, Megaphone, Note, SlidersHorizontal, Tag, User, Users } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import RoomNumber from '../RoomNumber';
import StatusBadge from '../StatusBadge';
import FieldLabel from '../FieldLabel';
import GuestPicker from '../GuestPicker';
import DateRangePicker from '../DateRangePicker';
import RoomChips from '../RoomChips';
import { useSettings } from '../SettingsProvider';
import StatusPicker from './StatusPicker';
import ColorPicker from './ColorPicker';
import RoomPicker from './RoomPicker';
import MoreOptions, { NOTE_FIELD } from './MoreOptions';
import FormFooter from './FormFooter';
import { useBookingForm } from './useBookingForm';
import FoldSection, { FoldGroup } from './FoldSection';
import { Moment, MomentPair, Stepper, usePhone } from './formParts';
import { colorFor } from '../../lib/colors';
import { STATUS_LABEL } from '../../lib/status';
import { fmtShort } from '../../lib/dates';

// Shown while a hold is open for editing: the two things that turn it into a real booking, in order, each ticked once done.
function ConfirmSteps({ hasGuest, onCancel, busy }) {
  const num = 'grid size-7 shrink-0 place-items-center rounded-md font-mono text-base font-semibold';
  return (
    <section aria-label="How to confirm this hold" className="animate-fade rounded-lg bg-accent-soft p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 className="t-title">To confirm this booking</h2>
        {onCancel && (
          <button type="button" className="btn btn-quiet -mr-2 -mt-1 shrink-0 px-3" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
      <ol className="mt-2 space-y-2 text-base">
        <li className="flex items-center gap-3">
          <span className={`${num} ${hasGuest ? 'bg-accent text-accent-ink' : 'bg-surface text-accent-strong ring-1 ring-accent'}`}>
            {hasGuest ? <Check size={16} weight="bold" aria-label="Done" /> : 1}
          </span>
          Type the guest’s name
        </li>
        <li className="flex items-center gap-3">
          <span className={`${num} bg-surface text-accent-strong ring-1 ring-accent`}>2</span>
          Press <strong>Confirm Booking</strong>
        </li>
      </ol>
    </section>
  );
}

/*
  Editing an existing booking or hold, built from the same parts and in the same order as a new booking (BookingWizard): Guest,
  Company, How many people, Colour, Room, Days (the same calendar picker), the two times, and a folded More options for what is rarely needed. Delete is not here: it is in the details
  (hold the button), so this form only has Cancel and Save Changes.
  On a phone (PC is as above) the sheet is full height: one container each for Room and dates, Guests, Status and More options
  (details and notes), and Cancel and Save side by side. Closing with changes asks in the footer; guard is how the sheet's X,
  swipe and Escape reach that question.
  Props: see useBookingForm, plus rooms, onCancel and guard.
*/
export default function EditBooking({ rooms, onCancel, onPreview, guard, ...rest }) {
  const f = useBookingForm(rest); // onPreview is left out on purpose: this form draws its own ghost, below
  const { settings } = useSettings();
  const several = f.targets.length > 1;
  const phone = usePhone();
  const [asking, setAsking] = useState(false);
  if (asking && !f.changed) setAsking(false); // put back by hand: nothing left to ask about
  const leave = useRef(null);
  leave.current = () => { // true: not yet, the footer is asking
    if (!phone || !f.changed || f.busy || f.saved || asking) return false;
    setAsking(true);
    return true;
  };
  useEffect(() => {
    if (!guard) return undefined;
    guard.current = () => leave.current();
    return () => { guard.current = null; };
  }, [guard]);
  const cancel = onCancel && (() => { if (!leave.current()) onCancel(); });
  // A field taken up is brought into sight with its label, once the header has let go of the top (FoldSection).
  const inSight = (e) => {
    const field = e.target;
    if (field.matches('input, select, textarea')) requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
  };
  // The keyboard takes room from below: the field being typed in is brought back into sight, clear of the header and the buttons.
  const form = useRef(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!phone || !view) return undefined;
    const see = () => { if (form.current?.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' }); };
    view.addEventListener('resize', see);
    return () => view.removeEventListener('resize', see);
  }, [phone]);

  // The change as a ghost on the calendar: while the form is open, a dashed bar shows where the booking would be with the new days,
  // times and room (the real bar fades), so the change can be seen before it is saved. Nothing is drawn while nothing differs.
  const original = f.booking;
  const roomIdsNow = several ? f.targets.map((t) => t.room_id) : f.roomIds;
  const statusChanged = f.status !== original.status;
  const colorChanged = (f.color || null) !== (original.color || null);
  const stayChanged =
    f.checkIn !== original.check_in || f.checkOut !== original.check_out ||
    (f.checkInTime || null) !== (original.check_in_time || null) || (f.checkOutTime || null) !== (original.check_out_time || null) ||
    (!several && f.roomIds[0] !== original.room_id);
  const changed = statusChanged || colorChanged || stayChanged;
  const tone = colorFor({ ...original, color: f.color, status: f.status }, settings);
  useEffect(() => {
    if (!onPreview) return undefined;
    if (changed && f.nights >= 1) {
      onPreview({
        roomIds: roomIdsNow, checkIn: f.checkIn, checkOut: f.checkOut, checkInTime: f.checkInTime || undefined, checkOutTime: f.checkOutTime || undefined,
        tone, status: f.status, locked: true, replaces: f.targets.map((t) => t.id),
        // Says what is different: the new status when it changed, otherwise that these are new days or a new room.
        name: `${original.name}, ${statusChanged ? STATUS_LABEL[f.status] : colorChanged && !stayChanged ? 'new colour' : 'new'}`,
      });
    } else onPreview(null);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changed, f.checkIn, f.checkOut, f.checkInTime, f.checkOutTime, f.nights, roomIdsNow.join(','), f.color, f.status]);
  useEffect(() => () => onPreview?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  // The sections fold: closed by default (a hold opens at the guest), several can be open together, so opening one never moves the
  // row that was tapped. A section that holds the problem opens itself and says so in its header.
  const [open, setOpen] = useState({ guest: f.isHoldEdit });
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const problemIn = !f.error ? null : /\bnote\b/i.test(f.error) ? (phone ? 'more' : 'notes') : /guest|name/i.test(f.error) ? 'guest' : /room|check-?in|check-?out|night|date|booked|taken|overlap/i.test(f.error) ? 'stay' : null;
  useEffect(() => { if (problemIn) setOpen((o) => (o[problemIn] ? o : { ...o, [problemIn]: true })); }, [f.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const problemText = (k) => (problemIn === k ? (k === 'guest' ? 'Add the guest’s name' : k === 'stay' ? 'Check rooms and days' : 'Check the note') : undefined);

  const guestName = (f.guestChoice?.guest?.name ?? f.guestChoice?.newGuest?.name ?? f.typedGuest.trim()) || f.initialGuest?.name || original.name || '';
  const roomNumbers = several ? f.targets.map((t) => t.room_number) : [rooms.find((r) => r.id === f.roomIds[0])?.number ?? original.room_number];
  const noteWords = f.mixedNotes ? 'Different notes' : f.notes.trim();

  const roomTags = (
    <>
      {roomNumbers.filter(Boolean).slice(0, 3).map((n) => <RoomNumber key={n} number={n} />)}
      {roomNumbers.filter(Boolean).length > 3 && <span>+{roomNumbers.filter(Boolean).length - 3}</span>}
    </>
  );
  const days = f.checkIn && f.checkOut ? `${fmtShort(f.checkIn)} to ${fmtShort(f.checkOut)}` : '';
  const party = [`${f.adults} ${Number(f.adults) === 1 ? 'adult' : 'adults'}`, Number(f.children) > 0 && `${f.children} ${Number(f.children) === 1 ? 'child' : 'children'}`].filter(Boolean).join(', ');
  const guestSummary = [guestName, f.organization.trim(), phone && party].filter(Boolean).join(', ') || 'Add a guest';
  const statusSummary = (
    <>
      {/* On the phone row Confirmed's pale chip has no edge to see, so its tick, not its padding, lines up with the title. */}
      {!f.isHoldEdit && <span className={phone && f.status === 'confirmed' ? '-ml-[9px]' : undefined}><StatusBadge status={f.status} /></span>}
      <span aria-label={f.color ? 'Own colour' : 'Automatic colour'} className="size-5 shrink-0 rounded-md" style={{ backgroundColor: tone.bg, boxShadow: `inset 0 0 0 1.5px ${tone.border}` }} />
    </>
  );

  const guestFields = (
    <>
    <div>
      <FieldLabel icon={User} htmlFor="guest-search">Guest</FieldLabel>
      <GuestPicker
        initial={f.initialGuest}
        onChange={f.setGuestChoice}
        onQuery={f.setTypedGuest}
        tone={tone}
      />
    </div>
    {f.isHold && (
      <div>
        <FieldLabel icon={Tag} htmlFor="b-label">Hold label (optional)</FieldLabel>
        <input id="b-label" name="label" className="field" placeholder="For example, Sharma wedding party…" value={f.label} onChange={(e) => f.setLabel(e.target.value)} autoComplete="off" />
      </div>
    )}
    <div>
      <FieldLabel as="span" icon={Buildings}>Company or group (optional)</FieldLabel>
      <CompanyPicker value={f.organization} onChange={f.editOrganization} companies={f.companies} />
    </div>
    <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
      <Stepper icon={Users} label="Adults" value={f.adults} min={1} onChange={f.setAdults} />
      <Stepper icon={Baby} label="Children" value={f.children} onChange={f.setChildren} />
    </div>
    {several && <p className="text-base text-muted">The total for all {f.targets.length} rooms, shared out between them.</p>}
    </>
  );
  const stayFields = (
    <>
    {several ? (
      <RoomChips numbers={f.targets.map((t) => t.room_number)} note={<p className="mt-2 text-base text-muted">Changes here apply to all of these rooms.</p>} />
    ) : (
      <RoomPicker rooms={rooms} roomIds={f.roomIds} roomTaken={f.roomTaken} onToggle={(id) => f.setRoomIds([id])} />
    )}
    <DateRangePicker checkIn={f.checkIn} checkOut={f.checkOut} onChange={f.setDates} isBusy={(d) => Boolean(f.nightBusy(d))} />
    <MomentPair>
      <Moment icon={CheckInIcon} tone="text-ok-text" label="Check-in" id="b-in" time={f.checkInTime} onTime={f.setCheckInTime} />
      <Moment icon={CheckOutIcon} tone="text-danger" label="Check-out" id="b-out" time={f.checkOutTime} onTime={f.setCheckOutTime} />
    </MomentPair>
    </>
  );
  const statusFields = (
    <>
    {!f.isHoldEdit && <StatusPicker value={f.status} onChange={f.setStatus} hideLabel />}
    <ColorPicker id="b-color-label" label="Colour" color={f.color} onChange={f.setColor} />
    </>
  );
  const detailFields = (
    <MoreOptions f={f} bare hideStatus hideParty hideColor hideNotes />
  );
  const noteFields = (
    <>
    {f.mixedNotes ? (
      f.targets.map((t) => (
        <div key={t.id}>
          <FieldLabel htmlFor={`b-notes-${t.id}`}>Room {t.room_number}</FieldLabel>
          <textarea id={`b-notes-${t.id}`} name={`notes-${t.id}`} rows={2} className={NOTE_FIELD} value={f.roomNotes[t.id] ?? ''} onChange={(e) => f.setRoomNote(t.id, e.target.value)} />
        </div>
      ))
    ) : (
      <div>
        {several && <FieldLabel htmlFor="b-notes">Note for all {f.targets.length} rooms</FieldLabel>}
        <textarea id="b-notes" name="notes" rows={3} aria-label={several ? undefined : 'Notes'} className={NOTE_FIELD} value={f.notes} onChange={(e) => f.setNotes(e.target.value)} />
      </div>
    )}
    </>
  );
  const fold = (key) => ({ id: `eb-${key}`, problem: problemText(key), open: Boolean(open[key]), onToggle: () => toggle(key), stacked: phone });

  return (
    <form ref={form} onFocus={phone ? inSight : undefined} onSubmit={(e) => { e.preventDefault(); f.submit(false); }} className={`form-area flex flex-1 flex-col gap-4 ${phone ? '[&_.btn]:min-h-12 [&_.field]:min-h-12 [&_.field]:scroll-mt-12' : 'pb-1'}`}>
      <div data-rubber className="flex flex-col gap-4">
      {f.isHoldEdit ? (
        <ConfirmSteps hasGuest={Boolean(f.guestChoice)} onCancel={cancel} busy={f.busy} />
      ) : (
        !phone && <h2 className="t-title">Edit booking</h2>
      )}

      {phone ? (
        <>
          <FoldGroup>
            <FoldSection {...fold('stay')} icon={Bed} title="Room and dates" summary={<>{roomTags}<span>{days}</span></>}>{stayFields}</FoldSection>
          </FoldGroup>
          <FoldGroup>
            <FoldSection {...fold('guest')} icon={User} title="Guests" summary={guestSummary}>{guestFields}</FoldSection>
          </FoldGroup>
          <FoldGroup>
            <FoldSection {...fold('status')} icon={Tag} title={f.isHoldEdit ? 'Colour' : 'Status'} summary={statusSummary}>{statusFields}</FoldSection>
          </FoldGroup>
          <FoldGroup>
            <FoldSection {...fold('more')} icon={SlidersHorizontal} title="More options" summary={<span className="line-clamp-2">{[f.channel, f.ratePlan, noteWords].filter(Boolean).join(', ')}</span>}>
              {detailFields}
              {noteFields}
            </FoldSection>
          </FoldGroup>
        </>
      ) : (
        <FoldGroup>
          <FoldSection {...fold('guest')} icon={User} title="Guest" summary={guestSummary}>{guestFields}</FoldSection>
          <FoldSection {...fold('stay')} icon={Bed} title="Room and dates" summary={<>{roomTags}{days && <span className="truncate">{days}</span>}</>}>{stayFields}</FoldSection>
          <FoldSection {...fold('status')} icon={Tag} title={f.isHoldEdit ? 'Colour' : 'Status and colour'} summary={statusSummary}>{statusFields}</FoldSection>
          <FoldSection {...fold('details')} icon={Megaphone} title="Details" summary={[f.channel, f.ratePlan].filter(Boolean).join(', ')}>{detailFields}</FoldSection>
          <FoldSection {...fold('notes')} icon={Note} title="Notes" summary={noteWords || 'Add a note'}>{noteFields}</FoldSection>
        </FoldGroup>
      )}
      </div>

      <FormFooter f={f} phone={phone} onCancel={f.isHoldEdit ? undefined : cancel} asking={asking} onKeep={() => setAsking(false)} onDiscard={onCancel} />
    </form>
  );
}

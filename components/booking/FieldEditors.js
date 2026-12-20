import { useLayoutEffect, useRef, useState } from 'react';
import { PencilSimple } from '@phosphor-icons/react';
import CompanyPicker from '../CompanyPicker';
import DateRangePicker from '../DateRangePicker';
import GuestPicker from '../GuestPicker';
import FieldLabel from '../FieldLabel';
import TimeSelect from '../TimeSelect';
import ColorPicker from './ColorPicker';
import RoomPicker from './RoomPicker';
import StatusPicker from './StatusPicker';
import { Choice, Stepper } from './formParts';
import { CHANNELS, RATE_PLANS } from './bookingOptions';
import { addDays, diffDays } from '../../lib/dates';

// The four editors of the booking details card (guest, stay, booking, note), one open at a time, in place of the group they edit (see useFieldEdit).
// Each shows every field of its group (label above the field, 12px between fields) and a Cancel and Save side by side. Text is 16px and every tap is at least 44px.

// A pencil beside an item. The icon is small; the tap area is 44px.
export function PencilButton({ label, onClick, disabled, className = '' }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid size-11 shrink-0 place-items-center rounded-md transition-colors duration-150 hover:bg-surface/60 disabled:opacity-45 ${className}`}
    >
      <PencilSimple size={18} aria-hidden="true" />
    </button>
  );
}

// The frame of every editor: the field, any problem, then Cancel and Save side by side (Save is the one filled button).
// bare: no box of its own (the editor sits in a white card already).
function Shell({ fe, onSave, saveDisabled = false, bare = false, children }) {
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (!saveDisabled && !fe.busy) onSave(); }}
      className={bare ? 'space-y-3' : 'space-y-3 rounded-lg bg-surface p-4'}
    >
      {children}
      {fe.error && <p role="alert" className="text-base font-medium text-danger">{fe.error}</p>}
      <div className="flex gap-3">
        <button type="button" className="btn btn-lg flex-1" onClick={fe.close} disabled={fe.busy}>Cancel</button>
        <button type="submit" className="btn btn-lg btn-primary flex-1" disabled={fe.busy || saveDisabled}>{fe.busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

const collapse = (v) => v.trim().replace(/\s+/g, ' ');

// The guest group: who (pick another guest), company, phone, email, and how many people.
export function GuestEditor({ fe, b, tone, party }) {
  const [choice, setChoice] = useState(null);
  const [typed, setTyped] = useState('');
  const [org, setOrg] = useState(b.organization ?? '');
  const [phone, setPhone] = useState(b.phone ?? '');
  const [email, setEmail] = useState(b.email ?? '');
  const [adults, setAdults] = useState(party.adults);
  const [children, setChildren] = useState(party.children);
  // Phone and email belong to the guest, so they only show while this is still the same guest.
  const sameGuest = Boolean(b.guest_id) && (!choice || choice.guestId === b.guest_id);
  const save = () => {
    const changes = { organization: collapse(org), adults, children };
    if (choice) changes.guestChoice = choice;
    else if (!b.guest_id && b.status === 'on_hold' && typed.trim()) changes.label = typed.trim(); // a hold with no guest takes a typed name as its label
    const contact = sameGuest ? { phone: phone.trim() || null, email: email.trim() || null } : null;
    fe.save(changes, contact);
  };
  return (
    <Shell fe={fe} onSave={save}>
      <GuestPicker initial={fe.f.initialGuest} onChange={setChoice} onQuery={setTyped} tone={tone} />
      <div>
        <FieldLabel htmlFor="fe-org">Company or group</FieldLabel>
        <CompanyPicker id="fe-org" value={org} onChange={setOrg} companies={fe.f.companies} />
      </div>
      {sameGuest && (
        <>
          <div>
            <FieldLabel htmlFor="fe-phone">Phone</FieldLabel>
            <input id="fe-phone" name="phone" type="tel" inputMode="tel" autoComplete="off" className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98450 12345" />
          </div>
          <div>
            <FieldLabel htmlFor="fe-email">Email</FieldLabel>
            <input id="fe-email" name="email" type="email" inputMode="email" autoComplete="off" spellCheck={false} className="field" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          </div>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Stepper label="Adults" value={adults} min={1} onChange={setAdults} />
        <Stepper label="Children" value={children} onChange={setChildren} />
      </div>
    </Shell>
  );
}

// The stay group: days (the picker opens first), the two times, then the room (one tap more). Rooms booked together keep their rooms and move together.
export function StayEditor({ fe, b, rooms, isBusy }) {
  const [days, setDays] = useState({ checkIn: b.check_in, checkOut: b.check_out });
  const [times, setTimes] = useState({ checkInTime: b.check_in_time ?? '', checkOutTime: b.check_out_time ?? '' });
  const [roomId, setRoomId] = useState(b.room_id);
  const [showRooms, setShowRooms] = useState(false);
  const targets = fe.f.targets;
  const single = targets.length === 1 && rooms.length > 0;
  const roomNumber = rooms.find((r) => r.id === roomId)?.number ?? b.room_number;
  const shown = (next) => fe.setDraft({ ...days, ...times, roomIds: [roomId], ...next });
  const valid = days.checkIn && days.checkOut && diffDays(days.checkIn, days.checkOut) >= 1;
  const taken = (id) => {
    if (!isBusy || id === b.room_id || !valid) return false;
    for (let d = days.checkIn; d < days.checkOut; d = addDays(d, 1)) if (isBusy(id, d, b.id)) return true;
    return false;
  };
  return (
    <Shell fe={fe} bare saveDisabled={!valid} onSave={() => fe.save({ ...days, ...times, ...(single ? { roomIds: [roomId] } : {}) })}>
      <DateRangePicker
        checkIn={days.checkIn}
        checkOut={days.checkOut}
        onChange={(checkIn, checkOut) => { setDays({ checkIn, checkOut }); shown({ checkIn, checkOut }); }}
        isBusy={(d) => Boolean(isBusy && targets.some((t) => isBusy(t.room_id, d, t.id)))}
      />
      <div className="grid grid-cols-2 gap-3">
        <TimeSelect id="fe-in-time" label="Check-in time" value={times.checkInTime} onChange={(v) => { setTimes({ ...times, checkInTime: v }); shown({ checkInTime: v }); }} />
        <TimeSelect id="fe-out-time" label="Check-out time" value={times.checkOutTime} onChange={(v) => { setTimes({ ...times, checkOutTime: v }); shown({ checkOutTime: v }); }} />
      </div>
      {single && (showRooms ? (
        <div>
          <FieldLabel as="span">Room</FieldLabel>
          <RoomPicker rooms={rooms} roomIds={[roomId]} roomTaken={taken} onToggle={(id) => { setRoomId(id); shown({ roomIds: [id] }); }} />
        </div>
      ) : (
        <button type="button" className="btn w-full justify-between" onClick={() => setShowRooms(true)}>
          <span>Room {roomNumber}</span>
          <span className="text-muted">Change room</span>
        </button>
      ))}
    </Shell>
  );
}

// The booking group: status, how it was booked, the meal plan and the colour.
export function BookingGroupEditor({ fe, b }) {
  const [status, setStatus] = useState(b.status);
  const [channel, setChannel] = useState(b.channel);
  const [plan, setPlan] = useState(b.rate_plan);
  const [color, setColor] = useState(b.color ?? null);
  return (
    <Shell fe={fe} onSave={() => fe.save({ status, channel, ratePlan: plan, color })}>
      <StatusPicker value={status} only={b.status === 'on_hold' ? ['confirmed', 'on_hold'] : undefined} onChange={(v) => { setStatus(v); fe.setDraft({ status: v, color }); }} />
      <Choice id="fe-channel" label="How did they book?" value={channel} onChange={setChannel} options={[...new Set([...CHANNELS, b.channel])].map((c) => [c, c])} />
      <Choice id="fe-plan" label="Meals included" value={plan} onChange={setPlan} options={RATE_PLANS} />
      <ColorPicker id="fe-color-label" color={color} onChange={(v) => { setColor(v); fe.setDraft({ status, color: v }); }} />
    </Shell>
  );
}

// The note: at least three lines, growing with the text.
export function NoteEditor({ fe, b }) {
  const [value, setValue] = useState(b.notes ?? '');
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <Shell fe={fe} onSave={() => fe.save({ notes: value })}>
      <div>
        <FieldLabel htmlFor="fe-note">Note</FieldLabel>
        <textarea ref={ref} id="fe-note" name="notes" rows={3} autoFocus className="field resize-none" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
    </Shell>
  );
}

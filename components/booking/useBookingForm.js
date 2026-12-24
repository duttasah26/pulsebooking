import { useEffect, useRef, useState } from 'react';
import { useRemoveBooking } from './useRemoveBooking';
import { api, useApi } from '../../lib/useApi';
import { useSettings } from '../SettingsProvider';
import { shareOut } from '../../lib/party';
import { addDays, diffDays } from '../../lib/dates';
import { success } from '../../lib/haptics';
import { WORD_AFTER, WORD_MIN } from '../SaveButton';

const NEVER_BUSY = () => false;

// A new booking that was started and left unfilled is kept on this device, so changing page (or a reload) does not lose it.
// It is cleared when the booking is saved or the draft is thrown away.
const DRAFT = 'pulse.bookingDraft';
// A draft is kept on this device, which at a front desk is shared: it holds a guest by id, name and company only, never a phone
// number or email. A guest not saved yet comes back as a name, and their contact is typed again.
const safeChoice = (c) => {
  if (c?.guestId) return { guestId: c.guestId, guest: c.guest ? { id: c.guest.id, name: c.guest.name, organization: c.guest.organization } : undefined };
  if (c?.newGuest) return { newGuest: { name: c.newGuest.name, organization: c.newGuest.organization } };
  return null;
};
export const clearBookingDraft = () => {
  try {
    localStorage.removeItem(DRAFT);
  } catch {}
};
const readDraft = () => {
  try {
    return JSON.parse(localStorage.getItem(DRAFT));
  } catch {
    return null;
  }
};

/*
  All the state and actions behind the booking form (the form components only draw it).
    create: mode="create", defaults = { roomIds, checkIn, checkOut, color?, guest? }. Several rooms can be booked at once.
    edit:   mode="edit", booking = a row from /api/bookings.
  isBusy(roomId, date, ignoreBookingId) says whether a room is taken that night, so taken rooms and nights are greyed out.
  onSaved(message?, entry?) refreshes the caller's data; entry ({ label, undo, redo }) is the saved change, for the page's Undo. onDone() runs after a save; onRemoved() after a delete (defaults to onDone).
  group: for a hold made of several rooms, all of its bookings. Saving applies to every room; deleting removes them all.
  onRemove(bookings): the page removes the bookings itself, instantly, and handles Undo.
  roomIds / onRoomIdsChange: the page may own the room list (so clicking a room header on the grid adds it).
*/
export function useBookingForm({
  mode, booking, defaults, isBusy = NEVER_BUSY, onSaved, onDone, onRemoved, onPreview,
  roomIds: controlledRoomIds, onRoomIdsChange, group, onRemove,
}) {
  const edit = mode === 'edit';
  const { settings } = useSettings();

  const [ownRoomIds, setOwnRoomIds] = useState(edit ? [booking.room_id] : defaults.roomIds);
  const roomIds = controlledRoomIds ?? ownRoomIds;
  const setRoomIds = (next) => {
    const value = typeof next === 'function' ? next(roomIds) : next;
    if (onRoomIdsChange) onRoomIdsChange(value);
    else setOwnRoomIds(value);
  };

  const [checkIn, setCheckIn] = useState(edit ? booking.check_in : defaults.checkIn);
  const [checkOut, setCheckOut] = useState(edit ? booking.check_out : defaults.checkOut);
  const [checkInTime, setCheckInTime] = useState(edit ? booking.check_in_time ?? '' : settings.checkInTime);
  const [checkOutTime, setCheckOutTime] = useState(edit ? booking.check_out_time ?? '' : settings.checkOutTime);
  const [status, setStatus] = useState(edit ? booking.status : 'confirmed');
  const [channel, setChannel] = useState(edit ? booking.channel : 'Direct');
  const [ratePlan, setRatePlan] = useState(edit ? booking.rate_plan : 'EP');
  // Editing rooms booked together shows their total guests; saving shares the total out over the rooms again.
  const together = edit && group && group.length > 1;
  const sumOf = (key) => (together ? group.reduce((total, x) => total + (x[key] ?? 0), 0) : booking[key]);
  const [adults, setAdults] = useState(edit ? sumOf('adults') : 1);
  const [children, setChildren] = useState(edit ? sumOf('children') : 0);
  const [notes, setNotes] = useState(edit ? booking.notes ?? '' : '');
  // Rooms booked together may each have their own note. Each room's note as it was when the form opened: a note is only sent to a room
  // when that room's note was changed here, so saving something else never writes one room's note over another's.
  const [firstNotes] = useState(() => (edit ? Object.fromEntries((group && group.length > 1 ? group : [booking]).map((t) => [t.id, (t.notes ?? '').trim()])) : {}));
  const mixedNotes = new Set(Object.values(firstNotes)).size > 1;
  const [roomNotes, setRoomNotes] = useState(firstNotes); // used when the rooms' notes differ: one field each
  // What the form opened with. Several rooms saved together only take what was changed here, so each keeps its own dates, times,
  // colour and so on otherwise.
  const [opened] = useState(() => (edit ? booking : null));
  const [openedRooms] = useState(() => (edit ? (group && group.length > 1 ? group : [booking]).map((t) => ({ ...t })) : []));
  const [color, setColor] = useState(edit ? booking.color ?? null : defaults.color ?? null); // palette key, #hex, or null = automatic
  const [organization, setOrganization] = useState(edit ? booking.organization ?? '' : '');
  const [label, setLabel] = useState(edit ? booking.label ?? '' : '');
  const [guestChoice, setGuestChoice] = useState(null);
  const [typedGuest, setTypedGuest] = useState(''); // text typed in the guest box, used as a hold label if no guest is picked
  // A break in the stay (new bookings only): the guest leaves on `from` and comes back on `to`, so it is saved as two stays.
  const [away, setAway] = useState(null);
  // More stays saved with this one, as one group under the same guest: [{ roomIds, checkIn, checkOut }] (new bookings only).
  const [extraStays, setExtraStays] = useState([]);
  const [error, setError] = useState('');
  const [restoredGuest, setRestoredGuest] = useState(null); // the guest a draft held, for the guest field to show again
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false); // it went through: the save button says so for a moment before the form closes
  const orgTouched = useRef(edit);
  const timesTouched = useRef(edit);
  const adultsTouched = useRef(edit);

  // The saved default times can arrive after a blank form is already showing: follow them until a time is picked by hand.
  useEffect(() => {
    if (timesTouched.current) return;
    setCheckInTime(settings.checkInTime);
    setCheckOutTime(settings.checkOutTime);
  }, [settings.checkInTime, settings.checkOutTime]);

  const initialGuest = edit && booking.guest_id
    ? { id: booking.guest_id, name: booking.name, phone: booking.phone, email: booking.email }
    : defaults?.guest ?? null;

  const nights = checkIn && checkOut ? diffDays(checkIn, checkOut) : 0;
  const targets = edit && group && group.length > 1 ? group : edit ? [booking] : [];
  // A hold that the server has not confirmed yet has a temporary (negative) id: it cannot be saved or deleted yet.
  const unconfirmed = edit && targets.some((t) => t.id < 0);
  const isHold = status === 'on_hold';
  const isHoldEdit = edit && booking.status === 'on_hold';
  const ignoreId = edit ? booking.id : null;
  const { remove, removing, removeError } = useRemoveBooking({ booking, targets, onRemove, onSaved, onDone: onRemoved ?? onDone });

  // Create mode: pick up the draft left behind (once), then keep it up to date as the form changes.
  const restored = useRef(edit);
  const waitingFor = useRef(null); // the saved draft's text, until the form has taken it in (so the first, empty render does not erase it)
  useEffect(() => {
    if (restored.current) return;
    const d = defaults?.roomIds?.length ? null : readDraft(); // a booking drawn on the grid starts fresh
    restored.current = true;
    if (!d) return;
    d.guestChoice = safeChoice(d.guestChoice); // a draft saved before this rule may hold contact details
    waitingFor.current = JSON.stringify(d);
    setTimeout(() => { waitingFor.current = null; }, 1500);
    if (Array.isArray(d.roomIds)) setRoomIds(d.roomIds);
    if (d.checkIn) setCheckIn(d.checkIn);
    if (d.checkOut) setCheckOut(d.checkOut);
    if (d.checkInTime !== undefined) { timesTouched.current = true; setCheckInTime(d.checkInTime); }
    if (d.checkOutTime !== undefined) setCheckOutTime(d.checkOutTime);
    if (d.status) setStatus(d.status);
    if (d.channel) setChannel(d.channel);
    if (d.ratePlan) setRatePlan(d.ratePlan);
    if (d.adults !== undefined) { adultsTouched.current = true; setAdults(d.adults); }
    if (d.children !== undefined) setChildren(d.children);
    if (d.notes) setNotes(d.notes);
    if (d.color) { colorTouched.current = true; setColor(d.color); }
    if (d.organization) { orgTouched.current = true; setOrganization(d.organization); }
    if (d.label) setLabel(d.label);
    if (d.guestChoice) setGuestChoice(d.guestChoice);
    if (d.typedGuest) setTypedGuest(d.typedGuest);
    if (d.guestChoice || d.typedGuest) setRestoredGuest({ choice: d.guestChoice, typed: d.typedGuest });
    if (Array.isArray(d.extraStays)) setExtraStays(d.extraStays);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (edit || !restored.current) return;
    const empty = !roomIds.length && !checkIn && !guestChoice && !typedGuest.trim() && !notes && !label && !extraStays.length;
    const snapshot = JSON.stringify({ roomIds, checkIn, checkOut, checkInTime, checkOutTime, status, channel, ratePlan, adults, children, notes, color, organization, label, guestChoice: safeChoice(guestChoice), typedGuest, extraStays });
    if (waitingFor.current) {
      if (snapshot !== waitingFor.current) return;
      waitingFor.current = null;
    }
    try {
      if (empty) localStorage.removeItem(DRAFT);
      else localStorage.setItem(DRAFT, snapshot);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomIds, checkIn, checkOut, checkInTime, checkOutTime, status, channel, ratePlan, adults, children, notes, color, organization, label, guestChoice, typedGuest, extraStays]);

  // Show the booking on the calendar grid while it is being filled in.
  useEffect(() => {
    if (onPreview && nights >= 1) onPreview({ roomIds, checkIn, checkOut, color });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomIds, checkIn, checkOut, color, nights]);

  // Companies already known, to suggest while typing the company. A company with a preset colour gives it to a new booking
  // until a colour is chosen by hand.
  const companyList = useApi('/api/companies').data ?? [];
  const colorTouched = useRef(edit);
  useEffect(() => {
    if (edit || colorTouched.current) return;
    const preset = companyList.find((c) => c.name.toLowerCase() === organization.trim().replace(/\s+/g, ' ').toLowerCase())?.color;
    if (preset) setColor(preset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organization, companyList.length]);

  // A guest's usual organization fills the field until it is edited by hand.
  const guestOrg = guestChoice?.guest?.organization ?? guestChoice?.newGuest?.organization;
  useEffect(() => {
    if (!orgTouched.current && guestOrg) setOrganization(guestOrg);
  }, [guestOrg]);

  // A new booking starts with one adult per room (4 rooms, 4 adults) until the number is typed in by hand.
  useEffect(() => {
    if (!adultsTouched.current) setAdults(Math.max(1, roomIds.length + extraStays.reduce((total, s) => total + s.roomIds.length, 0)));
  }, [roomIds.length, extraStays]);

  const nightBusy = (date) => roomIds.some((id) => isBusy(id, date, ignoreId));
  const roomTaken = (id) => {
    for (let d = checkIn; d < checkOut; d = addDays(d, 1)) if (isBusy(id, d, ignoreId)) return true;
    return false;
  };
  const toggleRoom = (id) =>
    setRoomIds((ids) => (ids.includes(id) ? (ids.length > 1 ? ids.filter((x) => x !== id) : ids) : [...ids, id]));
  const editOrganization = (value) => {
    orgTouched.current = true;
    setOrganization(value);
  };

  // A hold shows a name on the calendar: the label you typed, else the organization, else the guest text.
  const commonFields = (finalStatus) => {
    const holdLabel = label.trim() || organization.trim() || guestChoice?.newGuest?.name || typedGuest.trim() || null;
    return {
      check_in: checkIn, check_out: checkOut, status: finalStatus, channel, rate_plan: ratePlan,
      check_in_time: checkInTime || null, check_out_time: checkOutTime || null,
      adults: Number(adults), children: Number(children), notes: notes.trim() || null, color,
      organization: organization.trim() || null,
      label: finalStatus === 'on_hold' ? holdLabel : label.trim() || null,
    };
  };
  const notesNow = () => {
    const noteFor = (t) => ((mixedNotes ? roomNotes[t.id] : notes) ?? '').trim();
    return { noteFor, noteChanged: (t) => t.id in firstNotes && noteFor(t) !== firstNotes[t.id] };
  };
  // What an edit would send, one body per room. Save and the Save button both read this, so they cannot disagree.
  const editBodies = (finalStatus, guestId) => {
    const { noteFor, noteChanged } = notesNow();
    const { notes: _all, ...shared } = commonFields(finalStatus);
    const adultsPer = shareOut(adults, targets.length, 1);
    const childrenPer = shareOut(children, targets.length, 0);
    if (targets.length > 1) {
      const keep = (changed, ...keys) => { if (!changed) keys.forEach((k) => delete shared[k]); };
      const differs = (key) => String(shared[key] ?? '') !== String(opened[key] ?? '');
      keep(differs('check_in') || differs('check_out'), 'check_in', 'check_out');
      for (const key of ['status', 'channel', 'rate_plan', 'color', 'organization']) keep(differs(key), key);
      for (const key of ['check_in_time', 'check_out_time']) keep(differs(key), key);
      keep(label.trim() !== (opened.label ?? '') || differs('organization') || differs('status') || Boolean(guestChoice?.newGuest), 'label');
      delete shared.adults;
      delete shared.children;
    }
    const partyChanged = Number(adults) !== Number(sumOf('adults')) || Number(children) !== Number(sumOf('children'));
    return targets.map((t, i) => ({
      ...shared,
      ...(noteChanged(t) ? { notes: noteFor(t) || null } : {}),
      ...(targets.length === 1 ? { room_id: roomIds[0] } : partyChanged ? { adults: adultsPer[i], children: childrenPer[i] } : {}),
      ...(guestId ? { guest_id: guestId } : {}),
    }));
  };
  // Against the rooms as they were when the form opened: a value put back is no change.
  const differsFromOpened = (bodies) => Boolean(guestChoice?.newGuest)
    || bodies.some((body, i) => {
      const was = openedRooms.find((r) => r.id === targets[i].id);
      // A hold's label filled in from its company or guest is not a change anyone made.
      const filled = label.trim() === (was?.label ?? '') && organization.trim() === (was?.organization ?? '') && body.status === was?.status;
      return Object.keys(body).some((k) => !(k === 'label' && filled) && String(body[k] ?? '') !== String(was?.[k] ?? ''));
    });

  const submit = async (asHold, forceStatus) => {
    setError('');
    if (roomIds.length === 0) return setError('Choose at least one room.');
    if (nights < 1) return setError('Check-out must be after check-in.');
    if (away && !(away.from > checkIn && away.to > away.from && away.to < checkOut)) {
      return setError('The break must start after check-in and end before check-out, and the guest must be away at least one night.');
    }
    const finalStatus = forceStatus ?? (asHold ? 'on_hold' : status);
    if (finalStatus !== 'on_hold' && !guestChoice) {
      return setError('Please add the guest’s name first. A name is enough. To keep the room without a name, press Hold instead.');
    }

    setBusy(true);
    const started = Date.now();
    let savedIds = [];
    try {
      const common = commonFields(finalStatus);
      if (edit) {
        let guestId = guestChoice?.guestId;
        if (guestChoice?.newGuest) guestId = (await api('/api/guests', { method: 'POST', body: guestChoice.newGuest })).id;
        const { noteFor, noteChanged } = notesNow();
        // A note changed here, but also by someone else since the form opened, is shown first; only a second Save writes over it.
        for (const t of targets.filter(noteChanged)) {
          const theirs = ((await api(`/api/bookings/${t.id}`)).notes ?? '').trim();
          if (theirs !== firstNotes[t.id] && theirs !== noteFor(t)) {
            firstNotes[t.id] = theirs;
            throw new Error(`Room ${t.room_number} note was changed by someone else to “${theirs || 'nothing'}”. Save again to replace it.`);
          }
        }
        const bodies = editBodies(finalStatus, guestId);
        // What each room was before, for Undo: the same fields that are sent, each room's own.
        const before = targets.map((t, i) => Object.fromEntries(Object.keys(bodies[i]).map((key) => [key, t[key] ?? null])));
        const send = (list) => Promise.all(targets.map((t, i) => Object.keys(list[i]).length && api(`/api/bookings/${t.id}`, { method: 'PATCH', body: list[i] })));
        // Pressing Save with nothing changed saves nothing, so "last edited" does not move.
        const unchanged = !differsFromOpened(bodies);
        if (!unchanged) {
          await send(bodies);
          savedIds = targets.map((t) => t.id);
          const entry = {
            label: 'Booking edited',
            undo: async () => { await send(before); onSaved(); },
            redo: async () => { await send(bodies); onSaved(); },
          };
          onSaved(booking.status === 'on_hold' && finalStatus !== 'on_hold' ? 'Booking confirmed' : isHoldEdit ? 'Hold updated' : 'Booking updated', entry);
        }
      } else {
        const guestPart = guestChoice?.guestId
          ? { guest_id: guestChoice.guestId }
          : guestChoice?.newGuest ? { guest: guestChoice.newGuest } : {};
        const groupId = extraStays.length ? crypto.randomUUID() : null; // one group for every stay in this save
        // The guests are for the whole booking; the first stay takes what the further stays (one adult per room) leave.
        const extraRoomCount = extraStays.reduce((total, s) => total + s.roomIds.length, 0);
        const postBody = { ...common, adults: Math.max(roomIds.length, Number(adults) - extraRoomCount), ...guestPart, room_ids: roomIds, ...(groupId ? { group_id: groupId } : {}) };
        // With a break there are two stays for the same guest and rooms: check-in to the day they leave, and the day they come back to check-out.
        const first = away ? { ...postBody, check_out: away.from } : postBody;
        let made = await api('/api/bookings', { method: 'POST', body: first });
        let secondBody = null;
        if (away) {
          const guestId = made[0]?.guest_id;
          const { guest: _newGuest, ...rest } = postBody;
          secondBody = { ...rest, ...(guestId ? { guest_id: guestId } : {}), check_in: away.to };
          try {
            made = [...made, ...(await api('/api/bookings', { method: 'POST', body: secondBody }))];
          } catch (err) {
            await Promise.all(made.map((m) => api(`/api/bookings/${m.id}`, { method: 'DELETE' }))); // all or nothing
            throw err;
          }
        }
        // Other rooms and days for the same party: each is its own booking (or rooms), under the same guest and group.
        // All or nothing: if one is refused, everything made so far is taken back.
        const extraBodies = [];
        if (extraStays.length) {
          const guestId = made[0]?.guest_id;
          const { guest: _newGuest, ...base } = postBody;
          try {
            for (const s of extraStays) {
              const body = { ...base, ...(guestId ? { guest_id: guestId } : {}), room_ids: s.roomIds, check_in: s.checkIn, check_out: s.checkOut, check_in_time: (s.checkInTime ?? checkInTime) || null, check_out_time: (s.checkOutTime ?? checkOutTime) || null, adults: s.roomIds.length, children: 0 };
              extraBodies.push(body);
              made = [...made, ...(await api('/api/bookings', { method: 'POST', body }))];
            }
          } catch (err) {
            await Promise.all(made.map((m) => api(`/api/bookings/${m.id}`, { method: 'DELETE' })));
            throw err;
          }
        }
        const knownGuest = made[0]?.guest_id ?? null;
        savedIds = made.map((m) => m.id);
        const entry = {
          label: finalStatus === 'on_hold' ? 'Hold placed' : 'Booking created',
          undo: async () => { await Promise.all(made.map((m) => api(`/api/bookings/${m.id}`, { method: 'DELETE' }))); onSaved(); },
          redo: async () => {
            // The guest made the first time is reused, not created again.
            const { guest: _g, ...firstRest } = first;
            const again = { ...firstRest, ...(knownGuest ? { guest_id: knownGuest } : { guest: first.guest }) };
            made = await api('/api/bookings', { method: 'POST', body: again });
            if (secondBody) made = [...made, ...(await api('/api/bookings', { method: 'POST', body: { ...secondBody, guest_id: made[0]?.guest_id ?? secondBody.guest_id } }))];
            for (const body of extraBodies) made = [...made, ...(await api('/api/bookings', { method: 'POST', body: { ...body, guest_id: made[0]?.guest_id ?? body.guest_id } }))];
            onSaved();
          },
        };
        onSaved(away ? 'Booking created in two parts' : finalStatus === 'on_hold' ? 'Hold placed' : extraBodies.length ? `${made.length} bookings created` : roomIds.length > 1 ? `${roomIds.length} rooms booked` : 'Booking created', entry);
      }
      if (!edit) clearBookingDraft();
      setSaved(true);
      if (!edit) success(); // an edit's save bar gives its own
      // Saved is seen for 400ms. Where the button had already said Saving, that word gets its full time first.
      const took = Date.now() - started;
      await new Promise((resolve) => { setTimeout(resolve, 400 + (took > WORD_AFTER ? Math.max(0, WORD_AFTER + WORD_MIN - took) : 0)); });
      onDone();
      // Once the sheet has left, the calendar may stamp the new booking into place.
      if (savedIds.length) setTimeout(() => window.dispatchEvent(new CustomEvent('pulse:booking-saved', { detail: { ids: savedIds } })), 200);
    } catch (err) {
      setError(err instanceof TypeError ? 'Not saved. Check the connection and try again.' : err.message);
      setBusy(false);
    }
  };

  return {
    edit, saved, changed: !edit || differsFromOpened(editBodies(status, guestChoice?.guestId)), restoredGuest, booking, targets, unconfirmed, isHold, isHoldEdit, initialGuest, error: error || removeError, busy: busy || removing,
    roomIds, setRoomIds, toggleRoom, roomTaken, nightBusy,
    checkIn, checkOut, nights, setDates: (a, b) => { setCheckIn(a); setCheckOut(b); },
    setAdults: (v) => { adultsTouched.current = true; setAdults(v); },
    checkInTime, checkOutTime,
    setCheckInTime: (v) => { timesTouched.current = true; setCheckInTime(v); },
    setCheckOutTime: (v) => { timesTouched.current = true; setCheckOutTime(v); },
    status, setStatus, channel, setChannel, ratePlan, setRatePlan, adults, children, setChildren,
    notes, setNotes, mixedNotes, roomNotes, setRoomNote: (id, text) => setRoomNotes((all) => ({ ...all, [id]: text })), color, setColor: (v) => { colorTouched.current = true; setColor(v); }, companies: companyList, organization, editOrganization, label, setLabel,
    away, setAway, extraStays, setExtraStays, guestChoice, setGuestChoice, typedGuest, setTypedGuest, submit, remove,
  };
}

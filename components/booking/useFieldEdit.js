import { useCallback, useEffect, useRef, useState } from 'react';
import { useBookingForm } from './useBookingForm';
import { useEditGhost } from './useEditGhost';
import { api } from '../../lib/useApi';
import { diffDays } from '../../lib/dates';

const noop = () => {};

/*
  Edits one thing at a time on the booking details card, over the same save path as the whole form (useBookingForm.submit): the same API
  call, group handling (every room of a booking made together), hold or confirmed messages, and Undo / Redo.
    open:      the group being edited ('guest', 'stay', 'booking', 'note') or null
    openField(key) / close()   (close also calls onClosed, so a caller that asked for an editor at once knows it is done)
    save(changes): saves the booking with those form values changed (keys as in useBookingForm: checkIn, checkOut, checkInTime, checkOutTime, roomIds,
                   status, channel, ratePlan, adults, children, notes, color, organization, label, guestChoice). Everything else is read fresh
                   from the booking, so an older save can never put back old values. Resolves true when saved.
                   save(changes, guest): phone or email live on the guest, so `guest` ({ phone, email }) goes to the guest (PATCH /api/guests/:id), with its own Undo.
    setDraft(partial): shows a dashed ghost on the calendar for a date, time, room, colour or status not saved yet (useEditGhost); setDraft(null) clears it.
*/
export function useFieldEdit({ booking, group, isBusy, onSaved, onPreview, startOpen = null, onClosed }) {
  const f = useBookingForm({ mode: 'edit', booking, group, isBusy, onSaved, onDone: noop });
  const [open, setOpen] = useState(startOpen);
  const [draft, setDraftState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const together = group && group.length > 1;
  const sumOf = (key) => (together ? group.reduce((total, x) => total + (x[key] ?? 0), 0) : booking[key]);
  const snapshot = () => ({
    roomIds: [booking.room_id], checkIn: booking.check_in, checkOut: booking.check_out,
    checkInTime: booking.check_in_time ?? '', checkOutTime: booking.check_out_time ?? '',
    status: booking.status, channel: booking.channel, ratePlan: booking.rate_plan,
    adults: sumOf('adults'), children: sumOf('children'), notes: booking.notes ?? '', color: booking.color ?? null,
    organization: booking.organization ?? '', label: booking.label ?? '', guestChoice: null, typedGuest: '',
  });

  // The dashed ghost on the calendar for a change not saved yet.
  const shown = { ...snapshot(), ...draft };
  useEditGhost({
    edit: true, booking, targets: f.targets, roomIds: shown.roomIds, checkIn: shown.checkIn, checkOut: shown.checkOut,
    checkInTime: shown.checkInTime, checkOutTime: shown.checkOutTime, color: shown.color, status: shown.status,
    nights: shown.checkIn && shown.checkOut ? diffDays(shown.checkIn, shown.checkOut) : 0,
  }, onPreview);

  // Closing the card (or opening another booking) takes a ghost that is still showing off the calendar.
  const live = useRef(null);
  live.current = { onPreview, active: draft != null };
  useEffect(() => () => { if (live.current.active) live.current.onPreview?.(null); }, []);

  const setDraft = useCallback((next) => setDraftState(next), []);
  const openField = (key) => { setError(''); f.clearError(); setDraftState(null); setOpen(key); };
  const close = () => { setError(''); f.clearError(); setDraftState(null); setOpen(null); onClosed?.(); };

  // The two saves, without closing: the booking itself (the same submit as the whole form), and the guest's phone or email.
  const saveBooking = async (changes) => f.submit(false, undefined, { ...snapshot(), ...changes }, true);
  const saveGuestOnly = async (changes) => {
    if (!booking.guest_id) return true;
    const url = `/api/guests/${booking.guest_id}`;
    const before = Object.fromEntries(Object.keys(changes).map((k) => [k, booking[k] ?? null]));
    const same = Object.keys(changes).every((k) => String(changes[k] ?? '') === String(before[k] ?? ''));
    if (same) return true;
    try {
      await api(url, { method: 'PATCH', body: changes });
      onSaved('Guest updated', {
        label: 'Guest edited',
        undo: async () => { await api(url, { method: 'PATCH', body: before }); onSaved(); },
        redo: async () => { await api(url, { method: 'PATCH', body: changes }); onSaved(); },
      });
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  // changes: booking form values to change (or null); guest: { phone, email } to change on the guest (or null). The editor closes when both went through.
  const save = async (changes, guest = null) => {
    setError('');
    setBusy(true);
    let ok = true;
    if (guest) ok = await saveGuestOnly(guest);
    if (ok && changes) ok = await saveBooking(changes);
    setBusy(false);
    if (ok) close();
    return ok;
  };

  return { f, open, openField, close, save, setDraft, busy: busy || f.busy, error: error || f.error };
}

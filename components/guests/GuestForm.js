import { useState } from 'react';
import { Buildings, Envelope, Info, Note, Phone, Trash, User } from '@phosphor-icons/react';
import Sheet from '../Sheet';
import HoldButton from '../HoldButton';
import BookingSheet from '../booking/BookingSheet';
import FieldLabel from '../FieldLabel';
import ColorPicker from '../booking/ColorPicker';
import GuestStays from './GuestStays';
import GuestTop, { lastStayOf } from './GuestTop';
import SaveButton from '../SaveButton';
import { success } from '../../lib/haptics';
import { api } from '../../lib/useApi';

// A guest's details (name is required; phone, email and organization are optional) and, for an existing guest,
// every stay with Book Again. isNew creates a guest; otherwise it edits one.
export default function GuestForm({ isNew, guest, rooms, onClose, onChanged, onDrop, toast, onMerge, initialName = '' }) {
  const [form, setForm] = useState({
    name: guest?.name ?? initialName, phone: guest?.phone ?? '', email: guest?.email ?? '',
    organization: guest?.organization ?? '', notes: guest?.notes ?? '', color: guest?.color ?? null,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState(null);
  const [saved, setSaved] = useState(false); // the Save button says Saved for a moment
  const start = {
    name: guest?.name ?? initialName, phone: guest?.phone ?? '', email: guest?.email ?? '',
    organization: guest?.organization ?? '', notes: guest?.notes ?? '', color: guest?.color ?? null,
  };
  // Spaces at the ends are not a change (they are trimmed away on save).
  const trimmed = (o) => JSON.stringify({ ...o, name: o.name.trim(), phone: o.phone.trim(), email: o.email.trim(), organization: o.organization.trim(), notes: o.notes.trim() });
  const dirty = trimmed(form) !== trimmed(start);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  // Stays still on the calendar block deleting; deleted stays go with the guest.
  const liveStays = (guest?.bookings ?? []).filter((b) => !b.deleted_at).length;

  const remove = async () => {
    // The guest leaves the list and the sheet closes at once; a refusal brings the guest back and says why.
    onDrop?.(guest.id);
    onClose();
    try {
      await api(`/api/guests/${guest.id}`, { method: 'DELETE' });
      toast({
        message: `${guest.name} deleted`,
        tone: 'info',
        removal: true,
        actionLabel: 'Undo',
        onAction: async () => {
          try {
            await api(`/api/guests/${guest.id}/restore`, { method: 'POST' });
            toast({ message: `${guest.name} restored`, duration: 3000, tone: 'done' });
            onChanged();
          } catch (err) {
            toast({ message: `Could not restore: ${err.message}`, tone: 'problem' });
          }
        },
      });
      onChanged();
    } catch (err) {
      onChanged();
      toast({ message: `${guest.name} was not deleted: ${err.message}`, tone: 'problem' });
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!isNew && !dirty) return; // nothing changed: nothing is sent
    setError('');
    if (!form.name.trim()) return setError('Enter the guest’s name to save.');
    setBusy(true);
    try {
      const body = {
        name: form.name.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null,
        organization: form.organization.trim() || null, notes: form.notes.trim() || null, color: form.color,
      };
      if (isNew) await api('/api/guests', { method: 'POST', body });
      else await api(`/api/guests/${guest.id}`, { method: 'PATCH', body });
      if (isNew) toast({ message: 'Guest added', duration: 3000, tone: 'done' });
      else {
        // Undo puts the details back as they were before this save.
        const before = { name: guest.name, phone: guest.phone ?? null, email: guest.email ?? null, organization: guest.organization ?? null, notes: guest.notes ?? null, color: guest.color ?? null };
        toast({
          message: 'Guest updated',
          tone: 'done',
          actionLabel: 'Undo',
          onAction: async () => {
            try {
              await api(`/api/guests/${guest.id}`, { method: 'PATCH', body: before });
              onChanged();
            } catch (err) {
              toast({ message: `Could not undo: ${err.message}`, tone: 'problem' });
            }
          },
        });
      }
      onChanged();
      if (isNew) onClose();
      setBusy(false);
      setSaved(true);
      success();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Sheet
        title={isNew ? 'New Guest' : guest.name}
        onClose={onClose}
        footer={
          <div role="group" aria-label="Save" className="flex min-h-bar w-full items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-2 pl-2 text-base font-medium text-ink max-[359px]:sr-only">
              <Info size={20} aria-hidden="true" className="shrink-0 text-muted" />
              <span className="truncate">{isNew ? 'New guest' : dirty ? 'Unsaved changes' : 'No changes'}</span>
            </p>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {dirty && <button type="button" className="btn btn-quiet min-h-13 shrink-0 px-4" onClick={() => setForm(start)} disabled={busy || saved}>Reset</button>}
              <SaveButton
                type="submit"
                form="guest-form"
                state={saved ? 'saved' : busy ? 'saving' : 'idle'}
                words={{ idle: isNew ? 'Add Guest' : 'Save', saving: 'Saving', saved: 'Saved' }}
                changed={isNew || dirty}
                onDone={() => setSaved(false)}
                className="min-h-13 min-w-28 shrink-0 px-6"
              />
            </div>
          </div>
        }
      >
        <form id="guest-form" onSubmit={save} className="form-area space-y-4">
          {!isNew && <GuestTop organization={guest.organization} phone={guest.phone} last={lastStayOf(guest)} />}
          <div className="card space-y-4">
          <div>
            <FieldLabel icon={User} htmlFor="g-name">Name</FieldLabel>
            <input id="g-name" name="name" className="field" value={form.name} onChange={set('name')} autoComplete="off" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel icon={Phone} htmlFor="g-phone">Phone (optional)</FieldLabel>
              <input id="g-phone" name="phone" type="tel" inputMode="tel" className="field" value={form.phone} onChange={set('phone')} autoComplete="off" placeholder="+91 98450 12345" />
            </div>
            <div>
              <FieldLabel icon={Envelope} htmlFor="g-email">Email (optional)</FieldLabel>
              <input id="g-email" name="email" type="email" inputMode="email" className="field" value={form.email} onChange={set('email')} autoComplete="off" spellCheck={false} placeholder="name@example.com" />
            </div>
          </div>
          </div>
          <div className="card space-y-4">
          <div>
            <FieldLabel icon={Buildings} htmlFor="g-org">Company or group (optional)</FieldLabel>
            <input id="g-org" name="organization" className="field" value={form.organization} onChange={set('organization')} autoComplete="off" />
          </div>
          <ColorPicker
            id="g-color-label"
            label="Guest colour (optional)"
            autoLabel="None"
            color={form.color}
            onChange={(color) => setForm({ ...form, color })}
          />
          <div>
            <FieldLabel icon={Note} htmlFor="g-notes">Notes</FieldLabel>
            <textarea id="g-notes" name="notes" rows={3} className="field" value={form.notes} onChange={set('notes')} />
          </div>
          </div>
          {!isNew && onMerge && (
            <div className="card">
              <p className="t-headline">Listed twice?</p>
              <p className="t-footnote mb-4 mt-1">If this guest also appears under another spelling, you can combine them. You choose, and you see what happens first.</p>
              <button type="button" className="btn" onClick={onMerge}>
                Merge with Another Guest
              </button>
            </div>
          )}
          {!isNew && (
            <div className="card">
              <p className="t-headline">Delete this guest</p>
              <p className="t-footnote mb-4 mt-1">
                {liveStays > 0
                  ? `${guest.name} has ${liveStays} ${liveStays === 1 ? 'stay' : 'stays'} on the calendar. Delete those first, or merge this guest into another.`
                  : 'Moves the guest to Deleted, where they can be restored.'}
              </p>
              <HoldButton className="btn btn-danger" title="Press and hold to delete this guest" reminder="Hold the button to delete the guest" onConfirm={remove} disabled={busy || liveStays > 0}>
                <Trash size={18} aria-hidden="true" /> Hold to Delete Guest
              </HoldButton>
            </div>
          )}
          {error && <p role="alert" className="animate-shake rounded-lg bg-danger-soft px-4 py-3 text-base font-medium text-danger">{error}</p>}
        </form>

        {!isNew && <GuestStays guest={guest} rooms={rooms} onBookAgain={setBooking} />}
      </Sheet>

      {booking && (
        <BookingSheet
          mode="create"
          defaults={booking}
          rooms={rooms}
          onClose={() => setBooking(null)}
          onSaved={(m) => { onChanged(); if (m) toast({ message: m, duration: 3000, tone: 'done' }); }}
        />
      )}
    </>
  );
}

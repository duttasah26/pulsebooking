import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Bed, Buildings, Moon, Check, Clock, Envelope, Megaphone, Note, Phone, Receipt, SignIn, SignOut, Users, Stack, Trash, PencilSimple, NotePencil, User, ArrowUpRight } from '@phosphor-icons/react';
import StatusBadge from '../StatusBadge';
import ShineCard from '../ShineCard';
import HoldButton from '../HoldButton';
import PendingBanner from '../calendar/PendingBanner';
import { partyOf, partyText } from '../../lib/party';
import { useSettings } from '../SettingsProvider';
import DrawCheck from '../DrawCheck';
import { deepTone } from '../Count';
import { api } from '../../lib/useApi';
import { success } from '../../lib/haptics';
import { useRemoveBooking } from './useRemoveBooking';
import { formatTime } from '../TimeSelect';
import { colorFor, roomShade } from '../../lib/colors';
import { fmtBooked, fmtShort, nightsLabel } from '../../lib/dates';
import { displayName } from '../../lib/staff';

// One end of the stay: the date and the time, in large type. With no time of its own it shows the default time.
// Its title carries the check-in (green) or check-out (brick) symbol, as in the forms.
function Moment({ icon: Icon, tone, label, date, time, fallback }) {
  const shown = time || fallback;
  return (
    <div className="p-4">
      <p className="t-group flex items-center gap-2">
        {Icon && <Icon size={20} weight="fill" aria-hidden="true" className={`shrink-0 ${tone ?? 'text-muted'}`} />}
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold leading-tight tabular-nums">{fmtShort(date)}</p>
      <p className="font-mono text-base tabular-nums">{shown ? formatTime(shown) : 'No time set'}</p>
    </div>
  );
}

// One fact with its icon, level with the first line. tone: on the coloured card the icon is filled, larger and a deeper step of the card's colour.
function Line({ icon: Icon, children, className = '', title, tone }) {
  return (
    <li title={title} className={`flex items-start gap-2 ${className}`}>
      <Icon size={tone ? 20 : 16} weight={tone ? 'fill' : 'regular'} aria-hidden="true" className={`shrink-0 ${tone ? 'mt-0.5' : 'mt-1 text-muted dark:text-ink/70'}`} style={tone ? { color: tone } : undefined} />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

const draftKey = (id) => `pulse.noteDraft.${id}`;
const readDraft = (id) => {
  try {
    return sessionStorage.getItem(draftKey(id));
  } catch {
    return null;
  }
};
const keepDraft = (id, text) => {
  try {
    if (text === null) sessionStorage.removeItem(draftKey(id));
    else sessionStorage.setItem(draftKey(id), text);
  } catch {}
};

// The note: read it, or change it on the spot. An ink edge, never yellow (that is on hold). Saving sends only the note, to every room of the
// stay, with the same rules as the edit form (trimmed, empty removes it, unchanged saves nothing). Words typed and not saved are kept for this
// tab (sessionStorage), so closing the sheet does not lose them: opening the booking again brings the field back. The field holds its own
// text, so a live update never writes over it.
function NoteCard({ booking: b, targets, onSaved, onEditing }) {
  const [draft, setDraft] = useState(() => (b.deleted_at ? null : readDraft(b.id))); // null: reading, a string: editing
  const [phase, setPhase] = useState(''); // '', 'saving', 'saved'
  const [error, setError] = useState('');
  const [, redraw] = useState(0);
  const field = useRef(null);
  const actions = useRef(null);
  const pencil = useRef(null);
  const timer = useRef(null);
  const note = b.notes?.trim() ?? '';
  const editing = draft !== null;

  useEffect(() => { onEditing(editing); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), []);
  // The field grows with its words.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const start = () => {
    flushSync(() => { setError(''); setPhase(''); setDraft(note); }); // the field exists inside the tap, so a phone opens its keyboard
    const el = field.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
    actions.current?.scrollIntoView({ block: 'nearest' });
  };
  const stop = () => {
    keepDraft(b.id, null);
    flushSync(() => { setDraft(null); setPhase(''); setError(''); });
    pencil.current?.focus({ preventScroll: true });
  };
  const type = (text) => {
    setDraft(text);
    keepDraft(b.id, text === note ? null : text);
  };

  const save = async () => {
    if (phase) return;
    const next = draft.trim() || null;
    const before = targets.map((t) => t.notes ?? null);
    if (before.every((v) => (v ?? '') === (next ?? ''))) return stop();
    setError('');
    setPhase('saving');
    const send = async (values) => {
      await Promise.all(targets.map((t, i) => api(`/api/bookings/${t.id}`, { method: 'PATCH', body: { notes: values[i] } })));
      // Some pages keep the copy of the booking this sheet was opened with, so the copy is brought up to date too: the edit form starts from it.
      targets.forEach((t, i) => { t.notes = values[i]; });
      b.notes = values[Math.max(0, targets.findIndex((t) => t.id === b.id))];
    };
    try {
      const after = targets.map(() => next);
      await send(after);
      keepDraft(b.id, null);
      setPhase('saved');
      success();
      onSaved?.(undefined, {
        label: 'Note edited',
        undo: async () => { await send(before); redraw((n) => n + 1); onSaved(); },
        redo: async () => { await send(after); redraw((n) => n + 1); onSaved(); },
      });
      timer.current = setTimeout(() => { setDraft(null); setPhase(''); }, 900);
    } catch (err) {
      setPhase('');
      setError(`Note not saved. ${err instanceof TypeError ? 'Check the connection and try again.' : err.message}`);
    }
  };

  if (!editing && !note) {
    if (b.deleted_at) return null;
    return (
      <button type="button" ref={pencil} className="btn btn-quiet self-start" onClick={start} disabled={b.id < 0}>
        <NotePencil size={20} aria-hidden="true" /> Add Note
      </button>
    );
  }
  return (
    <section aria-labelledby="booking-note" className="rounded-lg border-2 border-ink bg-surface p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 id="booking-note" className="flex items-center gap-2 text-base font-semibold">
          <Note size={20} weight="fill" aria-hidden="true" className="shrink-0" /> Note
        </h4>
        {!editing && !b.deleted_at && (
          <button type="button" ref={pencil} className="btn btn-quiet btn-icon -my-2 -mr-2 size-11" aria-label="Edit note" title="Edit note" onClick={start} disabled={b.id < 0}>
            <PencilSimple size={20} aria-hidden="true" />
          </button>
        )}
      </div>
      {!editing ? (
        <p className="mt-1 whitespace-pre-wrap text-lg leading-7 [overflow-wrap:anywhere]">{note}</p>
      ) : (
        <>
          <textarea
            ref={field}
            aria-label="Note"
            rows={1}
            value={draft}
            readOnly={Boolean(phase)}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.preventDefault();
              e.stopPropagation(); // Escape drops the words, not the sheet
              stop();
            }}
            className="-mx-2 mt-1 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-md bg-surface-2 px-2 text-lg leading-7 text-ink"
          />
          {error && <p role="alert" className="mt-2 text-base font-medium text-danger">{error}</p>}
          <div ref={actions} className="mt-2 grid scroll-mb-4 grid-cols-2 gap-2">
            <button type="button" className="btn btn-quiet" onClick={stop} disabled={Boolean(phase)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={save} aria-busy={phase === 'saving'}>
              {phase === 'saved' && <DrawCheck />}
              <span aria-live="polite">{phase === 'saving' ? 'Saving' : phase === 'saved' ? 'Saved' : 'Save Note'}</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// A booking as plain details. The first card takes the booking's colour, so it matches its bar on the calendar.
// The pencil in the panel header switches to the form.
export default function BookingDetails({
  booking: b, group, rooms = [], onRemove, onSaved, onDone, onRemoved, onConfirm, onPutOnHold, groupCount = 0, onShowGroup, onShowInCalendar, pending, onSavePending, onCancelPending,
}) {
  const targets = group && group.length > 1 ? group : [b];
  const roomNights = targets.reduce((n, t) => n + Number(t.nights ?? 0), 0); // every room's nights added up when several are selected
  const { remove, removing } = useRemoveBooking({ booking: b, targets, onRemove, onSaved, onDone: onRemoved ?? onDone });
  const { settings } = useSettings();
  const c = colorFor(b, settings);
  // Everything on the coloured card is from its own family: icons a deeper step of it, the hairline and the small buttons fainter ones.
  const deep = deepTone(c.border);
  const hair = `color-mix(in srgb, ${c.border} 40%, transparent)`;
  const wash = `color-mix(in srgb, ${c.border} 16%, transparent)`;
  const party = partyOf(targets);
  const [noteOpen, setNoteOpen] = useState(false);
  // Edited = changed more than a minute after it was made (a booking's updated_at starts out equal to created_at).
  const edited = b.updated_at && b.created_at && new Date(b.updated_at) - new Date(b.created_at) > 60000;

  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* A change made by dragging waits here for Save. */}
      {pending?.items.some((i) => i.original.id === b.id) && (
        <PendingBanner items={pending.items} rooms={rooms} onSave={onSavePending} onCancel={onCancelPending} />
      )}

      {/* Who and where, in the booking's own colour (it matches its bar on the calendar): the status as a tag (dashed
          when on hold, so it reads without colour), the name, how to reach them, and the room or rooms as key tags. */}
      <ShineCard aria-label="Guest and room" className="relative rounded-lg border p-4" style={{ backgroundColor: c.soft ?? c.bg, borderColor: c.border }}>
        {/* Show this booking on the calendar: in the card's top right corner, out of the crowded header. */}
        {onShowInCalendar && (
          <button
            type="button"
            className="absolute right-3 top-3 grid size-8 place-items-center rounded-md transition-[filter] duration-150 before:absolute before:-inset-2 before:content-[''] hover:brightness-95"
            style={{ backgroundColor: wash, color: deep }}
            aria-label="Show in calendar"
            title="Show in calendar"
            onClick={() => onShowInCalendar(b)}
          >
            <ArrowUpRight size={18} weight="bold" aria-hidden="true" />
          </button>
        )}
        {/* Where: the room tags on their own row(s), so many rooms never share a line with the name. The "more rooms" button belongs to the same row. */}
        <div className="flex flex-wrap items-center gap-2 pr-12">
          <span className="sr-only">{targets.length > 1 ? 'Rooms' : 'Room'}</span>
          {[...new Set(targets.length > 1 ? targets.map((t) => t.room_number) : [b.room_number])].sort().map((n) => {
            const shade = roomShade({ number: n }, settings);
            return (
              <span key={n} className="rounded-sm px-2 py-0.5 font-mono text-lg font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>{n}</span>
            );
          })}
          {groupCount > 1 && onShowGroup && (
            <button type="button" className="btn btn-sm hover:brightness-95" style={{ backgroundColor: wash }} onClick={onShowGroup}>
              <Stack size={16} weight="fill" aria-hidden="true" style={{ color: deep }} /> {groupCount - 1} more {groupCount === 2 ? 'room' : 'rooms'}
            </button>
          )}
        </div>
        {/* Who, always on its own line: a confirmed booking is a green tick beside the name, as on the calendar bar; any other status keeps its
            word (dashed when on hold, so it reads without colour). */}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="t-title flex min-w-0 items-center gap-1 break-words">
            {b.name}
            {b.status === 'confirmed' && <Check size={20} weight="bold" aria-label="Confirmed" className="shrink-0 text-accent-text" />}
          </h3>
          {b.status !== 'confirmed' && <StatusBadge status={b.status} />}
        </div>
        {b.status === 'on_hold' && <p className="mt-1 text-[0.9375rem]">Not confirmed yet</p>}
        {/* The facts, on one strict grid of two columns so everything lines up: the long lines (email, company) take the full width, then phone, guests,
            how it was booked and the plan fill the columns in pairs. An odd one out takes the full width instead of leaving a hole. */}
        {(() => {
          const facts = [
            b.phone && { key: 'phone', icon: Phone, node: <a href={`tel:${b.phone.replace(/[^+\d]/g, '')}`} className="-my-3 inline-block py-3 underline decoration-ink/30 underline-offset-2 hover:decoration-ink hover:decoration-2">{b.phone}</a> },
            { key: 'party', icon: Users, node: <span title={partyText(party)}>{party.adults + party.children} {party.adults + party.children === 1 ? 'guest' : 'guests'}<span className="sr-only">, {partyText(party)}</span></span> },
            targets.length > 1 && { key: 'nights', icon: Moon, node: <span title={targets.length > 1 ? `${roomNights} room-nights: ${targets.length} rooms, ${b.nights} ${b.nights === 1 ? 'night' : 'nights'} each` : nightsLabel(b.nights)}>{nightsLabel(roomNights)}</span> },
            { key: 'via', icon: Megaphone, node: `via ${b.channel}`, title: `Booked via ${b.channel}` },
            { key: 'plan', icon: Receipt, node: `Plan ${b.rate_plan}` },
          ].filter(Boolean);
          return (
            <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 text-base" style={{ borderColor: hair }}>
              {b.email && <Line tone={deep} icon={Envelope} className="col-span-2"><a href={`mailto:${b.email}`} className="break-all underline decoration-ink/30 underline-offset-2 hover:decoration-ink hover:decoration-2">{b.email}</a></Line>}
              {b.organization && <Line tone={deep} icon={Buildings} className="col-span-2">{b.organization}</Line>}
              {!b.guest_id && <li className="col-span-2">No guest name yet</li>}
              {facts.map((f, i) => (
                <Line tone={deep} key={f.key} icon={f.icon} title={f.title} className={facts.length % 2 === 1 && i === facts.length - 1 ? 'col-span-2' : ''}>{f.node}</Line>
              ))}
            </ul>
          );
        })()}
      </ShineCard>

      {/* When: the two moments that matter most, large, with the length of the stay inside the same card. */}
      <section aria-label="Dates" className="overflow-hidden rounded-lg border border-line bg-surface">
        <div className="grid grid-cols-2 divide-x divide-line">
          <Moment icon={SignIn} tone="text-ok-text" label="Check-in" date={b.check_in} time={b.check_in_time} fallback={settings.checkInTime} />
          <Moment icon={SignOut} tone="text-danger" label="Check-out" date={b.check_out} time={b.check_out_time} fallback={settings.checkOutTime} />
        </div>
        <p className="border-t border-line px-4 py-3 text-center text-[0.9375rem] font-semibold text-muted">{nightsLabel(b.nights)}</p>
      </section>

      {/* The note, on its own so it is not missed, with a pencil to change it on the spot (not on a deleted booking). */}
      <NoteCard key={b.id} booking={b} targets={targets} onSaved={onSaved} onEditing={setNoteOpen} />

      <ul className="space-y-2 px-1 text-base">
        {b.created_at && (
          <Line icon={Clock}>
            <span title={new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}>
              Booked {fmtBooked(b.created_at)}{b.created_by ? ` by ${displayName(b.created_by)}` : ''}
            </span>
          </Line>
        )}
        {edited && (
          <Line icon={PencilSimple}>
            <span title={new Date(b.updated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}>
              Last edited {fmtBooked(b.updated_at)}{b.updated_by ? ` by ${displayName(b.updated_by)}` : ''}
            </span>
          </Line>
        )}
      </ul>

      {/* One button to a line, full width, so the words always fit (the side panel is narrow). While the note is being written the foot
          steps aside: Save Note is then the one green button, and the keyboard has room. */}
      {!noteOpen && (
        <div className="sticky bottom-0 -mx-4 mt-auto grid grid-cols-2 gap-3 border-t border-line bg-surface px-4 pb-3 pt-3">
          {b.status === 'on_hold' && onConfirm && (
            <button type="button" className="btn btn-block btn-primary col-span-2" onClick={() => onConfirm(b)} disabled={b.id < 0}>
              Confirm Booking
            </button>
          )}
          {/* A confirmed booking can go back on hold (the guest stays on it): right beside Delete. */}
          {(b.status === 'confirmed' || b.status === 'checked_in') && onPutOnHold && (
            <button type="button" className="btn btn-block btn-hold" onClick={() => onPutOnHold(b)} disabled={b.id < 0}>
              <Clock size={18} aria-hidden="true" /> Put on Hold
            </button>
          )}
          <HoldButton
            className={`btn btn-block btn-danger ${(b.status === 'confirmed' || b.status === 'checked_in') && onPutOnHold ? '' : 'col-span-2'}`}
            title={b.status === 'on_hold' ? 'Hold to cancel this hold' : 'Hold to delete'}
            onConfirm={remove}
            disabled={removing || b.id < 0}
          >
            <Trash size={18} aria-hidden="true" /> <span><span className="max-[400px]:hidden">Hold to </span>{b.status === 'on_hold' ? 'Cancel' : 'Delete'}</span>
          </HoldButton>
        </div>
      )}
    </div>
  );
}

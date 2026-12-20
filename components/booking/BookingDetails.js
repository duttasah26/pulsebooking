import { Buildings, Moon, Check, Clock, Envelope, Megaphone, Note, Palette, Phone, Receipt, SignIn, SignOut, Users, Stack, Tag, Trash, PencilSimple, User, ArrowUpRight } from '@phosphor-icons/react';
import StatusBadge from '../StatusBadge';
import ShineCard from '../ShineCard';
import HoldButton from '../HoldButton';
import PendingBanner from '../calendar/PendingBanner';
import { partyOf, partyText } from '../../lib/party';
import { useSettings } from '../SettingsProvider';
import { useRemoveBooking } from './useRemoveBooking';
import { formatTime } from '../TimeSelect';
import { colorFor, resolveColor, roomShade } from '../../lib/colors';
import { STATUS_LABEL } from '../../lib/status';
import { useFieldEdit } from './useFieldEdit';
import { BookingGroupEditor, GuestEditor, NoteEditor, PencilButton, StayEditor } from './FieldEditors';
import { fmtBooked, fmtShort, nightsLabel } from '../../lib/dates';
import { displayName } from '../../lib/staff';

// One end of the stay: the date and the time, in large type. With no time of its own it shows the default time.
// Its title carries the check-in (green) or check-out (brick) symbol, as in the forms.
function Moment({ icon: Icon, tone, label, date, time, fallback }) {
  const shown = time || fallback;
  return (
    <div className="bg-surface p-4">
      <p className="t-group flex items-center gap-2">
        {Icon && <Icon size={20} aria-hidden="true" className={`shrink-0 ${tone ?? 'text-muted'}`} />}
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold leading-tight tabular-nums">{fmtShort(date)}</p>
      <p className="font-mono text-base tabular-nums">{shown ? formatTime(shown) : 'No time set'}</p>
    </div>
  );
}

// One line of the card: a small icon, the words, and (when it can be edited) a pencil at the end. A line is at least 44px tall so the pencil is easy to hit.
function Line({ icon: Icon, children, className = '', title, onEdit, editLabel, disabled }) {
  return (
    <li title={title} className={`flex min-h-11 items-start gap-2 ${className}`}>
      <Icon size={16} aria-hidden="true" className="mt-3.5 shrink-0 text-muted dark:text-ink/70" />
      <span className="min-w-0 flex-1 break-words py-2.5">{children}</span>
      {onEdit && <PencilButton label={editLabel} onClick={onEdit} disabled={disabled} className="-mr-2" />}
    </li>
  );
}

// A booking as plain details. The first card takes the booking's colour, so it matches its bar on the calendar.
// Four pencils, one per group (guest, stay, booking, note), each open a small editor with all of that group's fields (see useFieldEdit); the rest stays as it is.
// startEdit: an item to open at once (the guest group, when a hold cannot be confirmed without a guest).
export default function BookingDetails({
  booking: b, group, rooms = [], isBusy, onPreview, startEdit = null, onEditEnd, onRemove, onSaved, onDone, onRemoved, onConfirm, onPutOnHold, groupCount = 0, onShowGroup, onShowInCalendar, pending, onSavePending, onCancelPending,
}) {
  const targets = group && group.length > 1 ? group : [b];
  const roomNights = targets.reduce((n, t) => n + Number(t.nights ?? 0), 0); // every room's nights added up when several are selected
  const { remove, removing } = useRemoveBooking({ booking: b, targets, onRemove, onSaved, onDone: onRemoved ?? onDone });
  const { settings } = useSettings();
  const c = colorFor(b, settings);
  const fe = useFieldEdit({ booking: b, group, isBusy, onSaved, onPreview, startOpen: startEdit, onClosed: startEdit ? onEditEnd : undefined });
  const party = partyOf(targets);
  const locked = b.id < 0; // a hold the server has not confirmed yet cannot be changed
  const edit = fe.open;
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
            className="absolute right-3 top-3 grid size-8 place-items-center rounded-md bg-surface/60 transition-colors duration-150 before:absolute before:-inset-1 before:content-[''] hover:bg-surface"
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
              <span key={n} className="rounded-md px-2 py-0.5 font-mono text-lg font-semibold" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>{n}</span>
            );
          })}
          {groupCount > 1 && onShowGroup && (
            <button type="button" className="btn btn-sm bg-surface/60 hover:bg-surface dark:bg-ink/10 dark:hover:bg-ink/15" onClick={onShowGroup}>
              <Stack size={16} aria-hidden="true" /> {groupCount - 1} more {groupCount === 2 ? 'room' : 'rooms'}
            </button>
          )}
        </div>
        {/* The guest group: name (a green tick beside it when confirmed, as on the calendar bar; any other status keeps its word, dashed when on hold),
            company, how to reach them and how many. One pencil, in the group's top corner, opens all of them together. */}
        {edit === 'guest' ? (
          <div className="mt-2"><GuestEditor fe={fe} b={b} tone={c} party={party} /></div>
        ) : (
          <>
            <div className="mt-2 flex items-start gap-x-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-2.5">
                <h3 className="t-title flex min-w-0 items-center gap-1 break-words">
                  {b.name}
                  {b.status === 'confirmed' && <Check size={20} weight="bold" aria-label="Confirmed" className="shrink-0 text-accent" />}
                </h3>
                {b.status !== 'confirmed' && <StatusBadge status={b.status} />}
              </div>
              <PencilButton label="Edit guest details" onClick={() => fe.openField('guest')} disabled={locked} className="-mr-2" />
            </div>
            <ul className="text-base">
              {b.email && <Line icon={Envelope}><a href={`mailto:${b.email}`} className="break-all underline decoration-ink/30 underline-offset-2 hover:decoration-ink">{b.email}</a></Line>}
              {b.phone && <Line icon={Phone}><a href={`tel:${b.phone.replace(/[^+\d]/g, '')}`} className="underline decoration-ink/30 underline-offset-2 hover:decoration-ink">{b.phone}</a></Line>}
              {b.organization && <Line icon={Buildings}>{b.organization}</Line>}
              {!b.guest_id && <Line icon={User}>No guest name yet</Line>}
              <Line icon={Users} title={partyText(party)}>
                <span className="font-mono">{party.adults + party.children}x</span><span className="sr-only"> {partyText(party)}</span>
              </Line>
              {targets.length > 1 && (
                <Line icon={Moon} title={`${roomNights} room-nights: ${targets.length} rooms, ${b.nights} ${b.nights === 1 ? 'night' : 'nights'} each`}>
                  <span className="font-mono">{roomNights}x</span><span className="sr-only"> {roomNights === 1 ? 'night' : 'nights'}</span>
                </Line>
              )}
            </ul>
          </>
        )}
        {/* The booking group: status, how it was booked, the meal plan and the colour, with one pencil on the first line. */}
        {edit === 'booking' ? (
          <div className="mt-3 border-t border-ink/10 pt-3"><BookingGroupEditor fe={fe} b={b} /></div>
        ) : (
          <ul className="mt-3 border-t border-ink/10 pt-1 text-base">
            <Line icon={Tag} onEdit={() => fe.openField('booking')} editLabel="Edit status, booking and colour" disabled={locked}>{STATUS_LABEL[b.status] ?? b.status}</Line>
            <Line icon={Megaphone} title={`Booked via ${b.channel}`}>via {b.channel}</Line>
            <Line icon={Receipt}>Plan {b.rate_plan}</Line>
            {b.color && (
              <Line icon={Palette}>
                <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="size-4 rounded-full border border-ink/20" style={{ backgroundColor: resolveColor(b.color)?.border ?? b.color }} />{resolveColor(b.color)?.name ?? 'Custom colour'}</span>
              </Line>
            )}
          </ul>
        )}
        {/* The note is a group of its own, the card's last block: it is what the desk most needs to read. Tapping the words opens it too. */}
        <div className="mt-3 border-t border-ink/10 pt-1">
          {edit === 'note' ? (
            <div className="pt-2"><NoteEditor fe={fe} b={b} /></div>
          ) : (
            <div className="flex min-h-11 items-start gap-2">
              <Note size={16} aria-hidden="true" className="mt-3.5 shrink-0 text-muted dark:text-ink/70" />
              <button
                type="button"
                className="min-w-0 flex-1 py-2.5 text-left text-base disabled:cursor-default"
                onClick={() => fe.openField('note')}
                disabled={locked}
                aria-label={b.notes?.trim() ? 'Edit note' : 'Add note'}
              >
                {b.notes?.trim()
                  ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{b.notes.trim()}</span>
                  : <span className="text-muted">Add note</span>}
              </button>
              <PencilButton label={b.notes?.trim() ? 'Edit note' : 'Add note'} onClick={() => fe.openField('note')} disabled={locked} className="-mr-2" />
            </div>
          )}
        </div>
      </ShineCard>

      {/* When: the two moments that matter most, large, with the length of the stay inside the same card. */}
      <section aria-label="Dates" className="relative overflow-hidden rounded-lg border border-line bg-surface">
        {edit === 'stay' ? (
          <div className="p-4"><StayEditor fe={fe} b={b} rooms={rooms} isBusy={isBusy} /></div>
        ) : (
          <>
            <div className="grid grid-cols-2 divide-x divide-line">
              <Moment icon={SignIn} tone="text-ok-text" label="Check-in" date={b.check_in} time={b.check_in_time} fallback={settings.checkInTime} />
              <Moment icon={SignOut} tone="text-danger" label="Check-out" date={b.check_out} time={b.check_out_time} fallback={settings.checkOutTime} />
            </div>
            <PencilButton label="Edit dates, times and room" onClick={() => fe.openField('stay')} disabled={locked} className="absolute right-1 top-1" />
          </>
        )}
        <p className="border-t border-line px-4 py-3 text-center text-[0.9375rem] font-semibold text-muted">{nightsLabel(b.nights)}</p>
      </section>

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

      {/* One button to a line, full width, so the words always fit (the side panel is narrow). */}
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
          <Trash size={18} aria-hidden="true" /> {b.status === 'on_hold' ? 'Hold to Cancel' : 'Hold to Delete'}
        </HoldButton>
      </div>
    </div>
  );
}

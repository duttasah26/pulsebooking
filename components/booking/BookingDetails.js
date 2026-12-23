import { useState } from 'react';
import { Bed, Buildings, Moon, Check, Clock, Envelope, Megaphone, Phone, Receipt, Users, Stack, Trash, PencilSimple, User, ArrowUpRight } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../StayIcons';
import StatusBadge from '../StatusBadge';
import ShineCard from '../ShineCard';
import HoldButton from '../HoldButton';
import PendingBanner from '../calendar/PendingBanner';
import { partyOf, partyText } from '../../lib/party';
import { useSettings } from '../SettingsProvider';
import NoteCard from './NoteCard';
import { deepTone } from '../Count';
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

// A booking as plain details. The first card takes the booking's colour, so it matches its bar on the calendar.
// The pencil in the panel header switches to the form.
export default function BookingDetails({
  booking: b, group, mates, rooms = [], onRemove, onSaved, onDone, onRemoved, onConfirm, onPutOnHold, groupCount = 0, onShowGroup, onShowInCalendar, pending, onSavePending, onCancelPending,
}) {
  const targets = group && group.length > 1 ? group : [b];
  const roomNights = targets.reduce((n, t) => n + Number(t.nights ?? 0), 0); // every room's nights added up when several are selected
  const { remove, removing } = useRemoveBooking({ booking: b, targets, onRemove, onSaved, onDone: onRemoved ?? onDone });
  const { settings } = useSettings();
  const c = colorFor(b, settings);
  // Everything on the coloured card is from its own family: icons a deeper step of it, the hairline and the small buttons fainter ones.
  const deep = deepTone(c);
  const hair = `color-mix(in srgb, ${c.border} 40%, transparent)`;
  const wash = `color-mix(in srgb, ${c.border} 16%, transparent)`;
  const party = partyOf(targets);
  // Every room booked together, also when only one of them is open: the note card shows and saves each room's own.
  const noteRooms = (mates?.length > 1 ? mates : targets).filter((t) => t.id === b.id || !t.deleted_at);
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
      <ShineCard aria-label="Guest and room" className="relative rounded-lg border p-4 transition-colors duration-150 ease-[ease]" style={{ backgroundColor: c.soft ?? c.bg, borderColor: c.border }}>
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
            word (dashed when on hold, so it reads without colour). Tick and badge share one place, the other one unseen, so putting a booking
            on hold or confirming it changes no height. */}
        <div className="mt-2 flex items-center gap-2">
          <h3 className="t-title min-w-0 break-words">{b.name}</h3>
          <span className="inline-grid shrink-0 items-center justify-items-start [&>*]:[grid-area:1/1]">
            {(b.status === 'confirmed' || b.status === 'on_hold') && (
              <>
                <Check size={20} weight="bold" aria-label="Confirmed" className={`text-accent-text ${b.status === 'confirmed' ? '' : 'invisible'}`} />
                <span className={b.status === 'on_hold' ? '' : 'invisible'}><StatusBadge status="on_hold" /></span>
              </>
            )}
            {b.status !== 'confirmed' && b.status !== 'on_hold' && <StatusBadge status={b.status} />}
          </span>
        </div>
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
          <Moment icon={CheckInIcon} tone="text-ok-text" label="Check-in" date={b.check_in} time={b.check_in_time} fallback={settings.checkInTime} />
          <Moment icon={CheckOutIcon} tone="text-danger" label="Check-out" date={b.check_out} time={b.check_out_time} fallback={settings.checkOutTime} />
        </div>
        <p className="border-t border-line px-4 py-3 text-center text-[0.9375rem] font-semibold text-muted">{nightsLabel(b.nights)}</p>
      </section>

      {/* The note, on its own so it is not missed, with a pencil to change it on the spot (not on a deleted booking). Several rooms: see NoteCard. */}
      <NoteCard key={b.id} booking={b} mates={noteRooms.some((t) => t.id === b.id) ? noteRooms : [b]} onSaved={onSaved} onEditing={setNoteOpen} />

      <ul className="space-y-2 px-1 text-base">
        {b.created_at && (
          <Line icon={Clock}>
            <span title={new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}>
              Booked {fmtBooked(b.created_at)}{b.created_by ? ` by ${displayName(b.created_by)}` : ''}
            </span>
          </Line>
        )}
        {/* The line is there from the start, unseen until the first change, so a change does not move the sheet. */}
        {b.created_at && (
          <Line icon={PencilSimple} className={edited ? '' : 'invisible'}>
            {edited && (
              <span title={new Date(b.updated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}>
                Last edited {fmtBooked(b.updated_at)}{b.updated_by ? ` by ${displayName(b.updated_by)}` : ''}
              </span>
            )}
          </Line>
        )}
      </ul>

      {/* Always two buttons side by side, one row: Put on Hold or Confirm Booking, then Delete (on a hold too: it is the same action). While the note is being written the foot
          steps aside: Save Note is then the one green button, and the keyboard has room. */}
      {!noteOpen && (
        <div className="sticky bottom-0 -mx-4 mt-auto grid grid-cols-2 gap-3 border-t border-line bg-surface px-4 pb-3 pt-3">
          {b.status === 'on_hold' && onConfirm && (
            <button type="button" className="btn btn-block btn-primary px-2" onClick={() => onConfirm(b)} disabled={b.id < 0}>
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
            className={`btn btn-block btn-danger ${((b.status === 'confirmed' || b.status === 'checked_in') && onPutOnHold) || (b.status === 'on_hold' && onConfirm) ? '' : 'col-span-2'}`}
            title={b.status === 'on_hold' ? 'Hold to delete this hold' : 'Hold to delete'}
            onConfirm={remove}
            disabled={removing || b.id < 0}
          >
            <Trash size={18} aria-hidden="true" /> <span><span className="max-[400px]:hidden">Hold to </span>Delete</span>
          </HoldButton>
        </div>
      )}
    </div>
  );
}

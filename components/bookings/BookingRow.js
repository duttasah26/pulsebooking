import { useState, useSyncExternalStore } from 'react';
import { partyOf } from '../../lib/party';
import Count, { deepTone } from '../Count';
import { Buildings, CalendarBlank, CaretDown, CaretRight, Check, Phone, PushPin, X } from '@phosphor-icons/react';
import { usePinned } from '../../lib/pinned';
import StatusBadge from '../StatusBadge';
import RoomNumber from '../RoomNumber';
import { useSettings } from '../SettingsProvider';
import { colorFor, resolveColor, roomShade, statusColor } from '../../lib/colors';
import { fmtDateTime, fmtDayMonth, fmtShort, today } from '../../lib/dates';

// The columns a view can show or hide. The guest's name is always there.
export const BOOKING_COLUMNS = [
  ['contact', 'Contact'],
  ['organization', 'Organization'],
  ['room', 'Room'],
  ['dates', 'Dates'],
  ['status', 'Status'],
];

// A date in a row: "Tue 24 Nov", or on a phone "24 Nov" (the weekday would push the room and the dates onto two lines).
const Day = ({ d }) => <><span className="sm:hidden">{fmtDayMonth(d)}</span><span className="hidden sm:inline">{fmtShort(d)}</span></>;

// A phone, upright or held sideways. Read as the row renders (rows only render in the browser, once the list is in), so there is no first frame
// in the wide shape.
const PHONE = '(max-width: 639px), (orientation: landscape) and (max-height: 500px)';
const watchPhone = (changed) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};
const usePhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);

// The stay in as few words as tell it: "24 to 27 Dec", "28 Dec to 1 Jan". The year is said only when the stay does not start this year.
// Given as its two ends, so each can take its own colour.
export function stayEnds(from, to) {
  const year = from.slice(0, 4);
  const other = year !== today().slice(0, 4);
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8, 10))) : fmtDayMonth(from);
  const across = other && year !== to.slice(0, 4);
  return [`${start}${across ? ` ${year}` : ''}`, `${fmtDayMonth(to)}${other ? ` ${to.slice(0, 4)}` : ''}`];
}

// Check-in and check-out in the colours of their arrows: teal in, brick out.
export const IN = 'font-semibold text-ok-text';
export const OUT = 'font-semibold text-danger';

const deletedDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

// One booking in the list, in two lines: its colour and the guest's name with the status, then a row of small facts, each with its icon
// (room, dates, nights, guests, organization, contact; each can be switched off in a view). A chevron at the end says the row opens.
// minimal: the quiet form for a narrow list (the Overview): the name, then room, dates, nights and guests in small plain text, no badge or chip.
// A phone's row is quieter and always the same shape: the room's chip in a column of its own (several rooms: a chip in the booking's colour that opens them), the name
// on up to two lines with its status at the right end, then the dates, then nights and guests as an icon and a number. The organization, the contact and a hold's Confirm and Cancel are in
// the booking itself, one tap away. A square beside the name shows only a colour of the booking's or guest's own.
// A deleted booking offers Restore; elsewhere a hold offers Confirm and Cancel in one click. Checked-out and cancelled stays are faded.
export default function BookingRow({ b, index = 0, onOpen, onRestore, onConfirm, onCancelHold, hidden = [], density = 'roomy', minimal = false, current = false }) {
  const { settings } = useSettings();
  const isDeleted = Boolean(b.deleted_at);
  const finished = !isDeleted && (b.status === 'checked_out' || b.status === 'cancelled');
  const contact = b.guest_id ? b.phone || b.email : null;
  const show = (key) => !hidden.includes(key);
  const rooms = [...new Set(b.rooms ?? [b.room_number])].sort();
  const members = b.members?.length > 1 ? b.members : null; // the rooms of one stay, gathered on this row
  const roomNights = (members ?? [b]).reduce((n, m) => n + Number(m.nights ?? 0), 0); // a stay in several rooms counts the nights of every room
  const party = partyOf(members ?? [b]); // everyone on the row: a stay in several rooms counts the guests of all of them
  const [open, setOpen] = useState(false);
  const phone = usePhone() && !minimal;
  const { ids: pinnedIds } = usePinned();
  const pinned = pinnedIds.includes(b.id) || Boolean(members?.some((m) => pinnedIds.includes(m.id))); // a pin beside the name, so a pinned booking is known without opening it
  const roomy = density !== 'compact';
  const colour = colorFor(b, settings);
  const deep = { color: deepTone(colour) }; // the row's icons are a deeper step of the booking's own colour
  // With a mouse on the row the room tag lifts a pixel (the chevron nudges too: .ico-right).
  const chevron = !isDeleted && !members && b.status !== 'on_hold'; // its arrow sits in the same 3.5rem slot as the rooms caret, so they line up
  const tray = members && open && (
    <ul aria-label={`Rooms of ${b.name}`} className="tray-in flex flex-wrap gap-2 bg-surface-2/60 px-4 py-3 pl-8 md:px-6 md:pl-12">
      {[...members].sort((x, y) => String(x.room_number).localeCompare(String(y.room_number))).map((m, mi) => {
        const shade = roomShade({ number: m.room_number }, settings);
        return (
          <li key={m.id} className="chip-in" style={{ '--i': mi }}>
            <button type="button" className={`rounded-sm px-3 py-1 font-mono text-base font-semibold transition-[filter] duration-150 hover:brightness-95 ${phone ? 'min-h-11 min-w-[52px]' : ''}`} style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }} onClick={() => onOpen(m, members)}>
              <span className="sr-only">Room </span>{m.room_number}
            </button>
          </li>
        );
      })}
    </ul>
  );
  const sheetRow = isDeleted ? '' : 'sheet-row hover:bg-surface-2 data-[open]:!bg-(--row-soft) data-[open]:!shadow-none [&:active:not(:has(button:not([data-row]):active))]:!bg-(--row-soft) active:!shadow-none';

  if (phone) {
    const own = resolveColor(b.color) ?? resolveColor(b.guest_color);
    const mark = rooms.length === 1 && own && own.key !== statusColor(b.status, settings).key ? own : null;
    const shade = roomShade({ number: rooms[0] }, settings);
    const chip = rooms.length > 1
      ? <span className="flex h-12 w-14 flex-col items-center justify-center rounded-md text-base font-semibold leading-5 text-ink" style={{ backgroundColor: colour.bg, boxShadow: `inset 0 0 0 1px ${colour.border}` }}><span>{rooms.length}</span><span>rooms</span></span>
      : (
        <span className="grid h-12 w-14 place-items-center rounded-md font-mono text-[1.0625rem] font-semibold text-ink" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>
          <span><span className="sr-only">Room </span>{rooms[0]}</span>
        </span>
      );
    const height = roomy ? 'min-h-[104px] py-3 short:min-h-[84px]' : 'min-h-16 py-2';
    const guests = party.adults + party.children;
    const [arrives, leaves] = stayEnds(b.check_in, b.check_out);
    return (
      <li style={{ '--i': index }} className={`row-in [content-visibility:auto] ${roomy ? '[contain-intrinsic-size:auto_104px]' : '[contain-intrinsic-size:auto_4rem]'}`}>
        <div data-open={current ? '' : undefined} style={{ '--row-soft': colour.soft }} className={`flex items-stretch ${sheetRow}`}>
          {members && !isDeleted && (
            <button type="button" className="flex shrink-0 items-center pl-4 pr-3 active:brightness-95" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the ${members.length} rooms of ${b.name}`} onClick={() => setOpen((v) => !v)}>
              {chip}
            </button>
          )}
          <button type="button" data-row disabled={isDeleted} onClick={() => onOpen(b, members)} className={`flex min-w-0 flex-1 items-center gap-3 pr-4 text-left ${members && !isDeleted ? '' : 'pl-4'} ${height} ${finished ? 'text-ink/75' : ''}`}>
            {show('room') && !(members && !isDeleted) && <span className="shrink-0">{chip}</span>}
            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-start gap-2 [&>:not(:first-child)]:h-6">
                <span className={`min-w-0 text-lg font-semibold leading-6 line-clamp-2 [overflow-wrap:anywhere] ${isDeleted ? 'line-through' : ''}`}>{b.name}</span>
                {pinned && !isDeleted && <PushPin size={14} weight="fill" aria-label="Pinned" className="shrink-0 text-muted" />}
                {mark && <span aria-hidden="true" className="flex shrink-0 items-center"><span className="size-[10px] rounded-[2px]" style={{ backgroundColor: mark.bg, boxShadow: `inset 0 0 0 1.5px ${mark.border}` }} /></span>}
                {show('status') && !isDeleted && <span className="ml-auto flex shrink-0 items-center"><StatusBadge status={b.status} tickOnly /></span>}
              </span>
              <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-base leading-6 text-muted">
                {isDeleted ? (
                  <span>Deleted {deletedDay.format(new Date(b.deleted_at))}{b.deleted_by ? ` by ${b.deleted_by}` : ''}</span>
                ) : (
                  <>
                    {show('dates') && <span className="whitespace-nowrap"><span className={IN}>{arrives}</span> to <span className={OUT}>{leaves}</span></span>}
                    {/* Nights and guests always stay together: under the dates on an upright phone, beside them when it is held sideways. */}
                    <span className="flex basis-full gap-4 short:basis-auto">
                    {show('dates') && <Count kind="nights" n={roomNights} size={18} iconStyle={deep} title={members ? `${roomNights} room-nights: ${members.length} rooms, ${b.nights} ${b.nights === 1 ? 'night' : 'nights'} each` : undefined} />}
                    {b.adults != null && <Count kind="guests" n={guests} size={18} iconStyle={deep} />}
                    </span>
                  </>
                )}
              </span>
            </span>
          </button>
          {isDeleted && (
            <button type="button" className="btn btn-sm mr-4 min-h-11 shrink-0 self-center" onClick={() => onRestore(b)}>
              Restore
            </button>
          )}
        </div>
        {tray}
      </li>
    );
  }

  return (
    // content-visibility keeps long lists cheap: rows far off screen are not painted
    <li style={{ '--i': index }} className={`row-in [content-visibility:auto] ${roomy ? '[contain-intrinsic-size:auto_4rem]' : '[contain-intrinsic-size:auto_2.5rem]'}`}>
      {/* Open or pressed: the pale tint of the booking's own colour, never grey (over .sheet-row's ink tint). */}
      <div data-open={current ? '' : undefined} style={{ '--row-soft': colour.soft }} className={`flex items-stretch ${sheetRow}`}>
      <button
        type="button"
        data-row
        disabled={isDeleted}
        onClick={() => onOpen(b, members)}
        className={`${isDeleted ? '' : 'group'} flex min-w-0 flex-1 items-center gap-3 pl-4 text-left ${chevron ? 'pr-0' : 'pr-4'} ${minimal ? 'min-h-14 py-3' : `md:pl-6 ${chevron ? '' : 'md:pr-6'} ${roomy ? 'min-h-[4.5rem] py-3' : 'min-h-11 py-1'}`} ${finished ? 'text-ink/75' : ''}`}
      >
        <span aria-hidden="true" className={`shrink-0 rounded-[4px] ${minimal ? 'size-3.5' : 'size-4'}`} style={{ backgroundColor: colour.bg, boxShadow: `inset 0 0 0 1.5px ${colour.border}` }} />
        <span className="min-w-0 flex-1">
          <span className={`flex min-w-0 items-center gap-x-2 gap-y-1 sm:gap-x-3 ${b.status === 'confirmed' && !isDeleted ? '' : 'flex-wrap'}`}>
            <span className={`min-w-0 [overflow-wrap:break-word] sm:truncate ${minimal ? 'text-[0.9375rem]' : 'text-[1.0625rem]'} font-semibold ${isDeleted ? 'line-through' : ''}`}>{b.name}</span>
            {pinned && !isDeleted && <PushPin size={14} weight="fill" aria-label="Pinned" className="shrink-0 text-muted" />}
            {show('status') && (
              isDeleted ? (
                <StatusBadge deleted>{`Deleted ${fmtDateTime(b.deleted_at)}${b.deleted_by ? ` by ${b.deleted_by}` : ''}`}</StatusBadge>
              ) : (
                <StatusBadge status={b.status} tickOnPhone />
              )
            )}
          </span>
          <span className={`mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 sm:gap-x-4 ${minimal ? 'text-[0.8125rem]' : 'text-[0.9375rem]'} text-muted`}>
            {show('room') && (
              <span className="flex flex-wrap items-center gap-1 transition-transform duration-150 group-hover:-translate-y-px motion-reduce:transform-none" title={`Rooms ${rooms.join(', ')}`}>
                {rooms.length > 1 ? (
                  <>
                    <span className="font-semibold text-ink">{rooms.length} rooms</span>
                    {Object.entries(rooms.reduce((acc, n) => ({ ...acc, [String(n)[0]]: (acc[String(n)[0]] ?? 0) + 1 }), {})).map(([f, count]) => (
                      <RoomNumber key={f} number={count} shadeOf={`${f}01`} label="" />
                    ))}
                  </>
                ) : (
                  <RoomNumber number={rooms[0]} />
                )}
              </span>
            )}
            {show('dates') && (
              <span className="flex items-center gap-1">
                <CalendarBlank size={minimal ? 16 : 18} weight="fill" aria-hidden="true" className="shrink-0" style={deep} />
                <span>
                  <span className={IN}><Day d={b.check_in} /></span> to <span className={OUT}><Day d={b.check_out} /></span>
                </span>
              </span>
            )}
            <span className="flex items-center gap-4">
            {show('dates') && (
              <Count words kind="nights" n={roomNights} size={minimal ? 16 : 18} iconStyle={deep} title={members ? `${roomNights} room-nights: ${members.length} rooms, ${b.nights} ${b.nights === 1 ? 'night' : 'nights'} each` : undefined} />
            )}
            {b.adults != null && (
              <Count words kind="guests" n={party.adults + party.children} size={minimal ? 16 : 18} iconStyle={deep} title={`${party.adults} adult${party.adults === 1 ? '' : 's'}${party.children ? `, ${party.children} child${party.children === 1 ? '' : 'ren'}` : ''}`} />
            )}
            </span>
            {show('organization') && b.organization && (
              <span className="flex min-w-0 items-center gap-1 max-sm:hidden">
                <Buildings size={18} weight="fill" aria-hidden="true" className="shrink-0" style={deep} />
                <span className="min-w-0 [overflow-wrap:break-word] sm:truncate">{b.organization}</span>
              </span>
            )}
            {show('contact') && (
              <span className="flex min-w-0 items-center gap-1 max-sm:hidden">
                {contact && <Phone size={18} weight="fill" aria-hidden="true" className="shrink-0" style={deep} />}
                <span className="min-w-0 [overflow-wrap:break-word] sm:truncate">{b.guest_id ? contact || 'No phone or email' : 'No guest yet'}</span>
              </span>
            )}
          </span>
        </span>
        {chevron && <span className="flex w-10 shrink-0 justify-center sm:w-14"><CaretRight size={18} aria-hidden="true" className="ico-right text-muted" /></span>}
      </button>
      {!isDeleted && b.status === 'on_hold' && onConfirm && (
        <div className="flex shrink-0 items-center gap-3 pr-3 sm:gap-2">
          <button type="button" className="btn btn-sm btn-soft" onClick={() => onConfirm(b)} aria-label={`Confirm hold, ${b.name}`}>
            <Check size={16} weight="bold" aria-hidden="true" /> <span className="hidden sm:inline">Confirm</span>
          </button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => onCancelHold(b)} aria-label={`Cancel hold, ${b.name}`}>
            <X size={16} weight="bold" aria-hidden="true" /> <span className="hidden sm:inline">Cancel</span>
          </button>
        </div>
      )}
      {members && !isDeleted && (
        <span className="flex w-10 shrink-0 items-center justify-center sm:w-14">
          <button type="button" className="btn btn-icon btn-quiet" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the ${members.length} rooms of ${b.name}`} onClick={() => setOpen((v) => !v)}>
            <CaretDown size={18} aria-hidden="true" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
          </button>
        </span>
      )}
      {isDeleted && (
        <button type="button" className="btn btn-sm m-3 self-center" onClick={() => onRestore(b)}>
          Restore
        </button>
      )}
      </div>
      {tray}
    </li>
  );
}

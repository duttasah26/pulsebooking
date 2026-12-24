import { useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import RoomNumber from '../RoomNumber';
import StatusBadge from '../StatusBadge';
import { NotificationIcon } from '../Live';
import { IN, OUT, stayEnds } from '../bookings/BookingRow';
import { addDays, fmtDayMonth, isDate, today } from '../../lib/dates';
import { COLORS, resolveColor } from '../../lib/colors';
import { STATUS_LABEL } from '../../lib/status';

/*
  What an answer of the assistant shows besides words (see lib/assistantParts.js, which builds it from the database): bookings, changes, guests,
  rooms, the figures of a month, or a change waiting for a yes. Drawn with the app's own rows, chips and buttons. A long list shows its first
  six rows and a button for the rest.
    live: this is the latest answer, so its buttons work    onOpen(path)    onYes / onNo: accept or refuse a change
*/
const FIRST = 6;
const box = 'overflow-hidden rounded-lg border border-line';

function Stay({ from, to }) {
  const [arrives, leaves] = stayEnds(from, to);
  return <span className="whitespace-nowrap"><span className={IN}>{arrives}</span> to <span className={OUT}>{leaves}</span></span>;
}

const Rooms = ({ numbers }) => <span className="flex flex-wrap gap-1">{numbers.map((n) => <RoomNumber key={n} number={n} />)}</span>;

// "2026-12-23 16:12" as "4:12 pm" today, "23 Dec, 4:12 pm" on another day, with the year when it is not this one.
function when(at) {
  const [day, time] = at.split(' ');
  const [h, m] = time.split(':').map(Number);
  const clock = `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
  if (day === today()) return clock;
  return `${fmtDayMonth(day)}${day.slice(0, 4) === today().slice(0, 4) ? '' : ` ${day.slice(0, 4)}`}, ${clock}`;
}

// A value of a change as staff read it: dates in words, a status by its name, a colour with its square.
function Value({ v, field }) {
  if (v === null || v === undefined || v === '') return <span className="text-muted">None</span>;
  if (v === true) return 'On';
  if (v === false) return 'Off';
  const text = String(v);
  const [a, b] = text.split(' to ');
  if (isDate(a) && isDate(b)) return <Stay from={a} to={b} />;
  if (/colou?r/i.test(field ?? '')) {
    const colour = resolveColor(text);
    if (colour) {
      return (
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-4 shrink-0 rounded-[4px]" style={{ backgroundColor: colour.bg, boxShadow: `inset 0 0 0 1.5px ${colour.border}` }} />
          {COLORS.find((c) => c.key === text)?.name ?? text}
        </span>
      );
    }
  }
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(text)) return text.slice(0, 5);
  return STATUS_LABEL[text] ?? text;
}

const FromTo = ({ was, now, field }) => (
  <span className="flex min-w-0 flex-wrap items-center gap-x-2">
    <span className="text-muted"><Value v={was} field={field} /></span>
    <ArrowRight size={16} weight="bold" aria-label="to" className="shrink-0 text-muted" />
    <span className="font-semibold"><Value v={now} field={field} /></span>
  </span>
);

function Row({ onClick, children }) {
  const shape = 'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left';
  return <li>{onClick ? <button type="button" onClick={onClick} className={`${shape} transition-colors duration-150 hover:bg-surface-2 active:bg-tint`}>{children}</button> : <div className={shape}>{children}</div>}</li>;
}

// Rows under quiet headings, in one box. Only the first few until the rest is asked for.
function List({ groups, row }) {
  const [all, setAll] = useState(false);
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  let left = all || total <= FIRST + 1 ? Infinity : FIRST;
  const seen = groups.map((g) => {
    const rows = g.rows.slice(0, left);
    left -= rows.length;
    return { ...g, rows };
  }).filter((g) => g.rows.length);
  return (
    <div className={box}>
      {seen.map((g, i) => (
        <section key={g.title ?? i} aria-label={g.title} className={i ? 'border-t border-line' : ''}>
          {g.title && <h3 className="t-group px-4 pt-3">{g.title}</h3>}
          <ul className="divide-y divide-line">{g.rows.map(row)}</ul>
        </section>
      ))}
      {!all && total > FIRST + 1 && (
        <button type="button" className="min-h-12 w-full border-t border-line px-4 font-semibold text-accent-text transition-colors duration-150 hover:bg-surface-2 active:bg-tint" onClick={() => setAll(true)}>Show All {total}</button>
      )}
    </div>
  );
}

const calendarPath = (id, checkIn) => `/?view=timeline&date=${addDays(checkIn, -3)}&span=21&open=${id}`;

function Bookings({ part, onOpen }) {
  return (
    <List
      groups={part.groups}
      row={(b) => (
        <Row key={b.id} onClick={b.deleted || b.status === 'cancelled' ? undefined : () => onOpen(calendarPath(b.id, b.check_in))}>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex items-start gap-2">
              <span className={`min-w-0 flex-1 font-semibold ${b.deleted ? 'line-through' : ''}`}>{b.who}</span>
              {b.deleted ? <StatusBadge deleted>Deleted</StatusBadge> : <StatusBadge status={b.status} tickOnly />}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted"><Rooms numbers={b.rooms} /><Stay from={b.check_in} to={b.check_out} /></span>
          </span>
        </Row>
      )}
    />
  );
}

function Changes({ part, onOpen }) {
  return (
    <List
      groups={[{ rows: part.rows }]}
      row={(c) => (
        <Row key={c.id} onClick={c.still_there && c.check_in ? () => onOpen(calendarPath(c.booking_id, c.check_in)) : undefined}>
          <span className="self-start"><NotificationIcon kind={c.kind} /></span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block"><span className="font-semibold">{c.by ?? 'Someone'}</span> {c.did}</span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{c.room && <RoomNumber number={c.room} />}<span className="min-w-0">{c.who}</span></span>
            {Object.entries(c.changed ?? {}).map(([field, { was, now }]) => (
              <span key={field} className="flex flex-wrap gap-x-2"><span className="text-muted">{field.charAt(0).toUpperCase() + field.slice(1)}</span><FromTo was={was} now={now} field={field} /></span>
            ))}
            <span className="block text-muted">{when(c.at)}</span>
          </span>
        </Row>
      )}
    />
  );
}

function Guests({ part, onOpen }) {
  return (
    <List
      groups={part.groups}
      row={(g) => (
        <Row key={g.id} onClick={() => onOpen(g.deleted ? '/guests?tab=deleted' : `/guests?q=${encodeURIComponent(g.name)}`)}>
          <span className="min-w-0 flex-1">
            <span className={`block font-semibold ${g.deleted ? 'line-through' : ''}`}>{g.name}</span>
            {g.organization && <span className="block text-muted">{g.organization}</span>}
          </span>
          <span className="shrink-0 text-muted">{g.stays} {g.stays === 1 ? 'stay' : 'stays'}</span>
        </Row>
      )}
    />
  );
}

function RoomsPart({ part }) {
  if (part.groups[0]?.numbers) {
    return (
      <div className={`${box} space-y-3 p-4`}>
        {part.groups.map((g, i) => <section key={i} className="space-y-1"><h3 className="t-group">{g.title}</h3><Rooms numbers={g.numbers} /></section>)}
      </div>
    );
  }
  return (
    <List
      groups={part.groups}
      row={(r) => (
        <Row key={r.number}>
          <RoomNumber number={r.number} />
          <span className="min-w-0 flex-1 font-semibold">{r.who ?? 'Free'}</span>
          {(r.until || r.next) && <span className="shrink-0 text-muted">{r.until ? `until ${fmtDayMonth(r.until)}` : `next ${fmtDayMonth(r.next)}`}</span>}
        </Row>
      )}
    />
  );
}

const Facts = ({ part }) => (
  <dl className={`${box} grid grid-cols-2 gap-4 p-4`}>
    {part.facts.map((f) => <div key={f.label} className="flex flex-col-reverse"><dt className="text-muted">{f.label}</dt><dd className="text-lg font-semibold tabular-nums">{f.value}</dd></div>)}
  </dl>
);

const TONES = { primary: 'btn-primary', danger: 'btn-danger', hold: 'btn-hold-solid' };

function Confirm({ part, live, onYes, onNo }) {
  const [all, setAll] = useState(false);
  const stays = all || part.stays.length <= FIRST + 1 ? part.stays : part.stays.slice(0, FIRST);
  return (
    <section aria-label={part.title} className={`${box} space-y-4 p-4`}>
      <h3 className="t-headline">{part.title}</h3>
      {stays.length > 0 && (
        <ul className="space-y-3">
          {stays.map((s, i) => (
            <li key={i} className="space-y-1">
              <span className="block font-semibold">{s.who}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><Rooms numbers={s.rooms} />{s.check_in && <Stay from={s.check_in} to={s.check_out} />}</span>
              {s.after && (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <ArrowRight size={16} weight="bold" aria-label="becomes" className="shrink-0 text-muted" />
                  {s.after.room && <RoomNumber number={s.after.room} />}
                  {s.after.check_in && <Stay from={s.after.check_in} to={s.after.check_out} />}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {stays.length < part.stays.length && <button type="button" className="btn min-h-tap w-full" onClick={() => setAll(true)}>Show All {part.stays.length}</button>}
      {part.facts.length > 0 && (
        <dl className="space-y-2">
          {part.facts.map((f) => (
            <div key={f.label} className="flex flex-wrap gap-x-3">
              <dt className="text-muted">{f.label}</dt>
              <dd className="min-w-0">{'now' in f ? <FromTo was={f.was} now={f.now} field={f.label} /> : <span className="font-semibold"><Value v={f.value} field={f.label} /></span>}</dd>
            </div>
          ))}
        </dl>
      )}
      {live && (
        <div className="flex gap-2">
          <button type="button" className="btn min-h-tap flex-1" onClick={onNo}>{part.yes === 'Cancel Booking' ? 'Keep It' : 'Cancel'}</button>
          <button type="button" className={`btn min-h-tap flex-1 ${TONES[part.tone]}`} onClick={onYes}>{part.yes}</button>
        </div>
      )}
    </section>
  );
}

const PARTS = { bookings: Bookings, changes: Changes, guests: Guests, rooms: RoomsPart, facts: Facts, confirm: Confirm };

export default function AnswerPart({ part, ...rest }) {
  const Part = PARTS[part.type];
  return Part ? <Part part={part} {...rest} /> : null;
}

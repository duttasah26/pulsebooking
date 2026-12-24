import sql from './db';
import { HttpError, parseDate } from './api';
import { addDays, addMonths, daysInMonth, diffDays, monthStart } from './dates';
import { createBookings } from './createBookings';
import { displayName } from './staff';
import { describeChange } from './describeChange';
import { listCompanies } from './companies';
import { duplicateGuests } from './duplicateGuests';
import { loadViews } from './savedViews';
import { mergeSettings } from './settings';
import { ACTION_TOOLS } from './assistantActions';

/*
  What the chat assistant can look up (read-only tools, here) and what it can change: book_stay, change_booking and restore_booking (at the
  bottom) and the tools in assistantActions.js (guests, merging, deleting, statuses, details, rooms, settings). Every write is two steps (a
  summary, then a yes from the person), one change per answer, and reversible: nothing is ever removed, only marked deleted. The tools above
  book_stay only run SELECT queries and return plain numbers and names. Contact details (phone, email, organization) come only from find_contact, when a question
  needs them. The assistant model calls these by name with JSON arguments
  (pages/api/assistant.js runs the loop). Each tool: { name, description, parameters, run(args) }.

  Conventions (also told to the model): dates are YYYY-MM-DD; a stay is check_in to check_out where check_out is the day
  the guest LEAVES, so nights = check_out - check_in. A booking that is deleted or cancelled does not count. Holds
  (status on_hold) are tentative: they block the room but are reported separately from real bookings.
*/

// Today's date in the property's time zone (India), whatever the server's own clock says.
export const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const LIVE = sql`b.deleted_at IS NULL AND b.status <> 'cancelled'`;

const range = (checkIn, checkOut) => {
  const a = parseDate(checkIn, 'check_in');
  const b = parseDate(checkOut, 'check_out');
  if (b <= a) throw new HttpError(400, 'check_out must be after check_in');
  if (diffDays(a, b) > 366) throw new HttpError(400, 'Ask for a range of at most a year');
  return [a, b];
};

// "2026-11", or "this", "next", "previous" (relative to today in India).
function monthRange(month) {
  const t = todayIST();
  let first;
  if (!month || month === 'this') first = monthStart(t);
  else if (month === 'next') first = addMonths(monthStart(t), 1);
  else if (month === 'previous' || month === 'last') first = addMonths(monthStart(t), -1);
  else if (/^\d{4}-\d{2}$/.test(month)) first = `${month}-01`;
  else throw new HttpError(400, 'month must be YYYY-MM, or this, next or previous');
  return [first, addMonths(first, 1), daysInMonth(first)];
}

// Staff say "ZB" for "Zee Bangla". A short query of 2 to 6 letters also matches every known guest, organization or hold
// label whose initials spell it, so searches find the full name. Returns the list of texts to look for.
const initials = (text) => String(text).split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0]).join('').toLowerCase();

async function searchTerms(query) {
  const typed = String(query ?? '').trim().slice(0, 60);
  const terms = new Set(typed ? [typed] : []);
  const letters = typed.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (letters.length >= 2 && letters.length <= 6) {
    const known = await sql`
      SELECT name AS n FROM guests WHERE deleted_at IS NULL
      UNION SELECT organization FROM guests WHERE deleted_at IS NULL AND organization IS NOT NULL
      UNION SELECT organization FROM bookings WHERE organization IS NOT NULL
      UNION SELECT label FROM bookings WHERE label IS NOT NULL AND label <> ''`;
    for (const { n } of known) if (n && initials(n) === letters) terms.add(n);
  }
  return [...terms].map((t) => `%${t}%`);
}

// What was typed, as an ILIKE pattern that finds it anywhere (its own % and _ are plain characters).
const contains = (value) => `%${String(value).trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const activeRooms = async () => (await sql`SELECT id, number FROM rooms WHERE active ORDER BY number`);

const freeRooms = (a, b) => sql`
  SELECT r.number
  FROM rooms r
  WHERE r.active AND NOT EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.room_id = r.id AND ${LIVE} AND b.stay && daterange(${a}::date, ${b}::date, '[)')
  )
  ORDER BY r.number`;

const dateProps = {
  check_in: { type: 'STRING', description: 'Check-in date, YYYY-MM-DD' },
  check_out: { type: 'STRING', description: 'Check-out date (the day they leave), YYYY-MM-DD' },
};

// The two dates of a logged stay ("[2026-12-24,2026-12-27)").
const stayOf = (row) => /(\d{4}-\d{2}-\d{2}),(\d{4}-\d{2}-\d{2})/.exec(row?.stay ?? '')?.slice(1) ?? [null, null];

// What an edit changed, field by field, in plain words: { dates: { was: '2026-12-24 to 2026-12-27', now: '...' } }.
const LOGGED = {
  status: 'status', channel: 'source', rate_plan: 'plan', adults: 'adults', children: 'children', notes: 'notes', label: 'label', organization: 'company',
  color: 'colour', check_in_time: 'check-in time', check_out_time: 'check-out time',
};
function changedFields({ old_row: was, new_row: now, room, old_room, who, old_guest }) {
  const out = {};
  if (was.stay !== now.stay) out.dates = { was: stayOf(was).join(' to '), now: stayOf(now).join(' to ') };
  if (was.room_id !== now.room_id) out.room = { was: old_room, now: room };
  if (was.guest_id !== now.guest_id) out.guest = { was: old_guest ?? null, now: now.guest_id ? who : null };
  for (const [key, label] of Object.entries(LOGGED)) if ((was[key] ?? null) !== (now[key] ?? null)) out[label] = { was: was[key] ?? null, now: now[key] ?? null };
  return out;
}

export const TOOLS = [
  {
    name: 'check_availability',
    description: 'Which rooms are free for a stay (check_in to check_out), and which are booked or on hold.',
    parameters: { type: 'OBJECT', properties: dateProps, required: ['check_in', 'check_out'] },
    async run({ check_in, check_out }) {
      const [a, b] = range(check_in, check_out);
      const all = await activeRooms();
      const free = (await freeRooms(a, b)).map((r) => r.number);
      const held = (
        await sql`
          SELECT DISTINCT r.number FROM bookings b JOIN rooms r ON r.id = b.room_id
          WHERE ${LIVE} AND b.status = 'on_hold' AND b.stay && daterange(${a}::date, ${b}::date, '[)') ORDER BY r.number`
      ).map((r) => r.number);
      return {
        check_in: a, check_out: b, nights: diffDays(a, b),
        free_rooms: free, free_count: free.length,
        unavailable_rooms: all.map((r) => r.number).filter((n) => !free.includes(n)),
        of_which_on_hold: held, total_rooms: all.length,
      };
    },
  },
  {
    name: 'find_room_block',
    description: 'Find rooms for a group: the best set of rooms_needed free rooms for a stay, preferring rooms next to each other on one floor.',
    parameters: { type: 'OBJECT', properties: { ...dateProps, rooms_needed: { type: 'INTEGER', description: 'How many rooms' } }, required: ['check_in', 'check_out', 'rooms_needed'] },
    async run({ check_in, check_out, rooms_needed }) {
      const [a, b] = range(check_in, check_out);
      const need = Math.max(1, Math.min(20, Number(rooms_needed) || 1));
      const free = (await freeRooms(a, b)).map((r) => r.number);
      const byFloor = new Map();
      for (const n of free) byFloor.set(n[0], [...(byFloor.get(n[0]) ?? []), n]);
      const options = [];
      for (const [floor, list] of byFloor) {
        if (list.length >= need) options.push({ floor, rooms: list.slice(0, need), note: 'together on one floor' });
      }
      if (!options.length && free.length >= need) options.push({ rooms: free.slice(0, need), note: 'spread over several floors' });
      return { check_in: a, check_out: b, rooms_needed: need, free_count: free.length, enough: free.length >= need, options: options.slice(0, 3) };
    },
  },
  {
    name: 'month_summary',
    description: 'Totals for a calendar month: room-nights booked, room-nights held, occupancy, free room-nights, guests, arrivals, departures. Use it for "how many nights this month", "total guests this month", "is next month busy".',
    parameters: { type: 'OBJECT', properties: { month: { type: 'STRING', description: 'YYYY-MM, or this, next, previous' } } },
    async run({ month }) {
      const [start, end, days] = monthRange(month);
      const span = sql`daterange(${start}::date, ${end}::date, '[)')`;
      const [n] = await sql`
        SELECT
          COALESCE(sum(upper(b.stay * ${span}) - lower(b.stay * ${span})) FILTER (WHERE b.status <> 'on_hold'), 0)::int AS booked_nights,
          COALESCE(sum(upper(b.stay * ${span}) - lower(b.stay * ${span})) FILTER (WHERE b.status = 'on_hold'), 0)::int AS held_nights,
          count(*) FILTER (WHERE b.status <> 'on_hold')::int AS booking_rows,
          count(*) FILTER (WHERE b.status = 'on_hold')::int AS hold_rows
        FROM bookings b WHERE ${LIVE} AND b.stay && ${span}`;
      // Every room row holds its share of the guests, so the total is the sum over the rows.
      const [g] = await sql`
        SELECT COALESCE(sum(b.adults), 0)::int AS adults, COALESCE(sum(b.children), 0)::int AS children,
               count(DISTINCT COALESCE(b.group_id::text, b.id::text))::int AS parties
        FROM bookings b WHERE ${LIVE} AND b.status <> 'on_hold' AND b.stay && ${span}`;
      const [m] = await sql`
        SELECT
          count(DISTINCT COALESCE(b.group_id::text, b.id::text)) FILTER (WHERE lower(b.stay) >= ${start}::date AND lower(b.stay) < ${end}::date)::int AS arrivals,
          count(DISTINCT COALESCE(b.group_id::text, b.id::text)) FILTER (WHERE upper(b.stay) > ${start}::date AND upper(b.stay) <= ${end}::date)::int AS departures
        FROM bookings b WHERE ${LIVE} AND b.status <> 'on_hold' AND b.stay && ${span}`;
      const rooms = (await activeRooms()).length;
      const available = rooms * days;
      return {
        month: start.slice(0, 7), days, rooms,
        available_room_nights: available,
        booked_room_nights: n.booked_nights,
        held_room_nights: n.held_nights,
        free_room_nights: Math.max(0, available - n.booked_nights - n.held_nights),
        occupancy_percent: available ? Math.round((n.booked_nights / available) * 1000) / 10 : 0,
        occupancy_with_holds_percent: available ? Math.round(((n.booked_nights + n.held_nights) / available) * 1000) / 10 : 0,
        guests: { adults: g.adults, children: g.children, total: g.adults + g.children, bookings: g.parties },
        arrivals: m.arrivals, departures: m.departures,
        note: 'Room-nights count one night in one room. Guests are everyone with a stay overlapping the month (added up over the rooms).',
      };
    },
  },
  {
    name: 'free_rooms_by_day',
    description: 'For each day in a range (at most 62 days) how many rooms are free, with the quietest and busiest days. Use it to find the best time to book or whether a period is available.',
    parameters: { type: 'OBJECT', properties: { from: { type: 'STRING', description: 'First day, YYYY-MM-DD' }, to: { type: 'STRING', description: 'Last day, YYYY-MM-DD' } }, required: ['from', 'to'] },
    async run({ from, to }) {
      const a = parseDate(from, 'from');
      const last = parseDate(to, 'to');
      if (last < a) throw new HttpError(400, 'to must not be before from');
      if (diffDays(a, last) > 61) throw new HttpError(400, 'Ask for at most 62 days at a time');
      const total = (await activeRooms()).length;
      const rows = await sql`
        SELECT d::date::text AS day, count(b.id)::int AS busy
        FROM generate_series(${a}::date, ${last}::date, interval '1 day') d
        LEFT JOIN bookings b ON ${LIVE} AND b.stay @> d::date
        GROUP BY d ORDER BY d`;
      const days = rows.map((r) => ({ day: r.day, free_rooms: Math.max(0, total - r.busy) }));
      const sorted = [...days].sort((x, y) => y.free_rooms - x.free_rooms || (x.day < y.day ? -1 : 1));
      return {
        total_rooms: total, days,
        quietest_days: sorted.slice(0, 5), busiest_days: [...sorted].reverse().slice(0, 5),
        fully_booked_days: days.filter((d) => d.free_rooms === 0).map((d) => d.day),
        average_free_rooms: Math.round((days.reduce((s, d) => s + d.free_rooms, 0) / days.length) * 10) / 10,
      };
    },
  },
  {
    name: 'find_contact',
    description:
      'Look up a contact (guest or organization) by name, part of a name, organization, phone or email. Initials such as ZB also work (ZB finds Zee Bangla). Returns their phone, email and organization, how many stays they have (upcoming, current, past), their next upcoming stay, and any bookings or holds made under that organization or label. Use it for "is ZB booking upcoming?", "what is Meera\'s phone number?", "when does Sharma arrive next?".',
    parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'Name, organization, phone, email or initials' } }, required: ['query'] },
    async run({ query }) {
      const like = await searchTerms(query);
      if (!like.length) throw new HttpError(400, 'Say who to look for');
      const today = todayIST();
      const guests = await sql`
        SELECT g.id, g.name, g.phone, g.email, g.organization, g.notes FROM guests g
        WHERE g.deleted_at IS NULL AND (g.name ILIKE ANY(${like}::text[]) OR g.organization ILIKE ANY(${like}::text[])
           OR g.phone ILIKE ANY(${like}::text[]) OR g.email ILIKE ANY(${like}::text[]))
        ORDER BY g.name LIMIT 8`;
      const stays = guests.length
        ? await sql`
            SELECT b.id, b.guest_id, r.number AS room, lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out, b.status, b.notes
            FROM bookings b JOIN rooms r ON r.id = b.room_id
            WHERE ${LIVE} AND b.guest_id = ANY(${guests.map((g) => g.id)}::int[]) ORDER BY lower(b.stay), r.number`
        : [];
      const matches = guests.map((g) => {
        const mine = stays.filter((x) => x.guest_id === g.id);
        const upcoming = mine.filter((x) => x.check_in > today);
        const current = mine.filter((x) => x.check_in <= today && x.check_out > today);
        const past = mine.filter((x) => x.check_out <= today);
        const brief = (x) => (x ? { booking_id: x.id, room: x.room, check_in: x.check_in, check_out: x.check_out, status: x.status, notes: x.notes } : null);
        return {
          guest_id: g.id, name: g.name, organization: g.organization, phone: g.phone, email: g.email, notes: g.notes,
          stays: { total: mine.length, upcoming: upcoming.length, current: current.length, past: past.length },
          has_upcoming_booking: upcoming.length > 0,
          next_upcoming_stay: brief(upcoming[0]),
          current_stay: brief(current[0]),
          last_past_stay: brief(past[past.length - 1]),
        };
      });
      // Bookings and holds typed with an organization or a label but no guest saved under it.
      const underName = await sql`
        SELECT r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), 'On hold') AS who, b.organization,
               lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out, b.status, b.notes
        FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
        WHERE ${LIVE} AND (b.organization ILIKE ANY(${like}::text[]) OR b.label ILIKE ANY(${like}::text[]))
          AND upper(b.stay) > ${today}::date
        ORDER BY lower(b.stay), r.number LIMIT 12`;
      return {
        searched_for: query,
        matches,
        upcoming_bookings_under_this_organization_or_label: underName,
        has_upcoming_booking_under_organization_or_label: underName.length > 0,
        today,
      };
    },
  },
  {
    name: 'arrivals_and_departures',
    description:
      'Who ARRIVES, who LEAVES and who is ALREADY STAYING, sorted into separate lists. Always use this for "who is arriving today", "who is checking out tomorrow", "who is in the house", "any check-ins this weekend". Only the people in the arriving list arrive.',
    parameters: {
      type: 'OBJECT',
      properties: {
        from: { type: 'STRING', description: 'The day, YYYY-MM-DD (default today)' },
        to: { type: 'STRING', description: 'Last day, for several days (default the same day; at most 31 days)' },
      },
    },
    async run({ from, to }) {
      const a = from ? parseDate(from, 'from') : todayIST();
      const z = to ? parseDate(to, 'to') : a;
      if (z < a || diffDays(a, z) > 30) throw new HttpError(400, 'Use a range of at most 31 days');
      // A guest who changes rooms has two bookings back to back: the second is not an arrival, and the first is not a departure.
      const rows = await sql`
        SELECT b.id, b.group_id::text AS group_id, r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who, b.organization,
               lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out, b.status, b.adults, b.children, b.notes, g.notes AS guest_notes,
               EXISTS (SELECT 1 FROM bookings o WHERE o.guest_id = b.guest_id AND o.id <> b.id AND o.deleted_at IS NULL
                 AND o.status NOT IN ('cancelled', 'on_hold') AND lower(o.stay) < lower(b.stay) AND upper(o.stay) >= lower(b.stay)) AS here_before,
               EXISTS (SELECT 1 FROM bookings o WHERE o.guest_id = b.guest_id AND o.id <> b.id AND o.deleted_at IS NULL
                 AND o.status NOT IN ('cancelled', 'on_hold') AND upper(o.stay) > upper(b.stay) AND lower(o.stay) <= upper(b.stay)) AS here_after
        FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
        WHERE ${LIVE} AND lower(b.stay) <= ${z}::date AND upper(b.stay) >= ${a}::date
        ORDER BY lower(b.stay), r.number`;
      const plain = ({ here_before, here_after, ...row }) => row;
      const within = (day) => day >= a && day <= z;
      return {
        from: a, to: z,
        arriving: rows.filter((r) => within(r.check_in) && !r.here_before).map(plain),
        leaving: rows.filter((r) => within(r.check_out) && !r.here_after).map(plain),
        already_staying_since_before: rows.filter((r) => r.check_in < a && r.check_out > a).map(plain),
        already_here_and_taking_another_room: rows.filter((r) => within(r.check_in) && r.here_before).map(plain),
        giving_up_a_room_but_staying_on: rows.filter((r) => within(r.check_out) && r.here_after).map(plain),
        how_to_read: 'One row is one room. on_hold is a tentative booking. checked_in means they are already in.',
      };
    },
  },
  {
    name: 'list_bookings',
    description:
      'Bookings and holds with everything recorded about each: room, guest or hold label, organization, dates, nights, status, party size, channel, rate plan, notes, WHEN it was made (booked_on, India time) and BY WHOM (booked_by), and when it was last changed. Default: every stay that touches the next 7 days, INCLUDING guests who came earlier and are still here (so not a list of arrivals: use arrivals_and_departures for who arrives or leaves). Use it for "what is on hold", "who is in room 204", "what was booked today", "who made the last booking", "which bookings came from Phone". Filter by stay dates (from, to), by the day it was made (made_from, made_to), status, room or name. Ask for cancelled or deleted ones with include.',
    parameters: {
      type: 'OBJECT',
      properties: {
        from: { type: 'STRING', description: 'First day of the stay range, YYYY-MM-DD (default today, unless made_from or made_to is given)' },
        to: { type: 'STRING', description: 'Last day of the stay range, YYYY-MM-DD (default 7 days after from)' },
        made_from: { type: 'STRING', description: 'Only bookings made on or after this day (India), YYYY-MM-DD' },
        made_to: { type: 'STRING', description: 'Only bookings made on or before this day (India), YYYY-MM-DD' },
        status: { type: 'STRING', description: 'confirmed, checked_in, checked_out, cancelled or on_hold (default: all live ones)' },
        include: { type: 'STRING', description: 'live (default), cancelled, deleted or all' },
        room: { type: 'STRING', description: 'One room number, for example 204' },
        name: { type: 'STRING', description: 'Part of a guest name, organization or hold label. Initials such as ZB also work.' },
        any_date: { type: 'BOOLEAN', description: 'true: every stay whatever its dates, past ones too, for "has Sharma stayed before", "every booking of Zee Bangla", "all deleted bookings"' },
        with_notes: { type: 'BOOLEAN', description: 'true: only bookings that have a note (on the booking or on its guest). With no dates: every stay from today on. Use it for "any notes today", "read the notes"' },
        notes: { type: 'STRING', description: 'Words to find inside the notes, for example "airport" or "late"; past and coming stays unless dates are given' },
        newest_first: { type: 'BOOLEAN', description: 'Put the most recently made bookings first (use for "latest bookings")' },
        limit: { type: 'INTEGER', description: 'How many to return, at most 100 (default 40)' },
      },
    },
    async run({ from, to, made_from, made_to, status, include, room, name, any_date, with_notes, notes, newest_first, limit }) {
      const t = todayIST();
      const made = Boolean(made_from || made_to);
      const words = String(notes ?? '').trim();
      const noted = Boolean(with_notes || words);
      const stayFilter = Boolean(from || to) || (!made && !any_date && !noted);
      const fromTodayOn = with_notes && !words && !stayFilter && !made && !any_date && !name;
      const a = from ? parseDate(from, 'from') : t;
      const z = to ? parseDate(to, 'to') : addDays(a, 7);
      if (stayFilter && (z < a || diffDays(a, z) > 366)) throw new HttpError(400, 'Use a stay range of at most a year');
      const madeA = made_from ? parseDate(made_from, 'made_from') : null;
      const madeZ = made_to ? parseDate(made_to, 'made_to') : null;
      const mode = include || (status === 'cancelled' ? 'cancelled' : 'live');
      const scope =
        mode === 'cancelled' ? sql`b.deleted_at IS NULL AND b.status = 'cancelled'`
        : mode === 'deleted' ? sql`b.deleted_at IS NOT NULL`
        : mode === 'all' ? sql`TRUE`
        : LIVE;
      const like = name ? await searchTerms(name) : null;
      const cap = Math.max(1, Math.min(100, Number(limit) || 40));
      const rows = await sql`
        SELECT b.id, r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who,
               b.organization, lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out,
               (upper(b.stay) - lower(b.stay))::int AS nights, b.status, b.adults, b.children,
               b.channel, b.rate_plan, b.notes, g.notes AS guest_notes, b.label, (b.group_id IS NOT NULL) AS part_of_group, b.group_id::text AS group_id,
               to_char(b.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS booked_on, b.created_by AS booked_by,
               to_char(b.updated_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS last_changed, b.updated_by AS last_changed_by,
               to_char(b.deleted_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS deleted_on, b.deleted_by
        FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
        WHERE ${scope}
          ${stayFilter && noted ? sql`AND lower(b.stay) <= ${z}::date AND upper(b.stay) >= ${a}::date` : stayFilter ? sql`AND b.stay && daterange(${a}::date, ${addDays(z, 1)}::date, '[)')` : sql``}
          ${fromTodayOn ? sql`AND upper(b.stay) >= ${t}::date` : sql``}
          ${noted ? sql`AND (btrim(COALESCE(b.notes, '')) <> '' OR btrim(COALESCE(g.notes, '')) <> '')` : sql``}
          ${words ? sql`AND (b.notes ILIKE ${contains(words)} OR g.notes ILIKE ${contains(words)})` : sql``}
          ${madeA ? sql`AND (b.created_at AT TIME ZONE 'Asia/Kolkata')::date >= ${madeA}::date` : sql``}
          ${madeZ ? sql`AND (b.created_at AT TIME ZONE 'Asia/Kolkata')::date <= ${madeZ}::date` : sql``}
          ${status ? sql`AND b.status = ${String(status)}::booking_status` : sql``}
          ${room ? sql`AND r.number = ${String(room)}` : sql``}
          ${like ? sql`AND (g.name ILIKE ANY(${like}::text[]) OR b.organization ILIKE ANY(${like}::text[]) OR b.label ILIKE ANY(${like}::text[]))` : sql``}
        ORDER BY ${newest_first ? sql`b.created_at DESC` : sql`lower(b.stay), r.number`}
        LIMIT ${cap}`;
      for (const row of rows) {
        row.booked_by = displayName(row.booked_by) || null; // a login that is an email address is shown without the @domain
        row.last_changed_by = displayName(row.last_changed_by) || null;
        row.deleted_by = displayName(row.deleted_by) || null;
      }
      return {
        stay_range: stayFilter ? { from: a, to: z } : fromTodayOn ? 'today and later' : 'any',
        only_with_notes: noted || undefined,
        made_range: made ? { from: madeA, to: madeZ } : 'any',
        count: rows.length, truncated: rows.length === cap, bookings: rows,
      };
    },
  },
  {
    name: 'booking_history',
    description:
      'The full log of every change to bookings since the app began: who made, edited, confirmed, cancelled, checked in or out, deleted or restored a booking, and when (India time), with exactly what it was before and after (dates, room, guest, status, guests, notes, times, colour and so on). Newest first. Use it for "who changed room 204", "what was deleted today", "what did Ravi do yesterday", "what happened to the Sharma booking", "what was it before". With a booking, room, guest or person given and no dates, it looks through ALL of the history; otherwise the last 30 days. Changes to guest details, rooms and settings are not kept in any log: say so if asked.',
    parameters: {
      type: 'OBJECT',
      properties: {
        booking_id: { type: 'INTEGER', description: 'One booking, by the id list_bookings returns (deleted ones too)' },
        room: { type: 'STRING', description: 'Room number: changes to bookings that are or were in it' },
        name: { type: 'STRING', description: 'Part of the guest name, organization or label on the booking, now or before the change' },
        by: { type: 'STRING', description: 'Part of the name of the person who made the change. "assistant" finds what was done through you; "Automatic" finds automatic check-outs.' },
        action: { type: 'STRING', description: 'insert (made), update (edited), delete or restore' },
        became: { type: 'STRING', description: 'Only changes that turned a booking into this status: confirmed, on_hold, checked_in, checked_out or cancelled' },
        from: { type: 'STRING', description: 'First day (India) the change happened, YYYY-MM-DD' },
        to: { type: 'STRING', description: 'Last day the change happened, YYYY-MM-DD (default today)' },
        limit: { type: 'INTEGER', description: 'At most 200 (default 40)' },
      },
    },
    async run({ booking_id, room, name, by, action, became, from, to, limit }) {
      const z = to ? parseDate(to, 'to') : todayIST();
      const about = Boolean(booking_id || room || name || by);
      const a = from ? parseDate(from, 'from') : about ? null : addDays(z, -30);
      if (a && z < a) throw new HttpError(400, 'to must not be before from');
      const cap = Math.max(1, Math.min(200, Number(limit) || 40));
      const like = name ? await searchTerms(name) : null;
      const rows = await sql`
        SELECT h.id, to_char(h.changed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS at, h.changed_by, h.action, h.booking_id,
               h.old_row, h.new_row, r.number AS room, r0.number AS old_room,
               COALESCE(g.name, NULLIF(x.s->>'label', ''), NULLIF(x.s->>'organization', ''), 'On hold') AS who, g0.name AS old_guest,
               now_b.id AS live_id
        FROM booking_history h
        CROSS JOIN LATERAL (SELECT COALESCE(h.new_row, h.old_row) AS s) x
        LEFT JOIN rooms r ON r.id = (x.s->>'room_id')::int
        LEFT JOIN rooms r0 ON r0.id = (h.old_row->>'room_id')::int
        LEFT JOIN guests g ON g.id = (x.s->>'guest_id')::int
        LEFT JOIN guests g0 ON g0.id = (h.old_row->>'guest_id')::int
        LEFT JOIN bookings now_b ON now_b.id = h.booking_id AND now_b.deleted_at IS NULL
        WHERE (h.changed_at AT TIME ZONE 'Asia/Kolkata')::date <= ${z}::date
          ${a ? sql`AND (h.changed_at AT TIME ZONE 'Asia/Kolkata')::date >= ${a}::date` : sql``}
          ${booking_id ? sql`AND h.booking_id = ${Number(booking_id)}` : sql``}
          ${room ? sql`AND (r.number = ${String(room)} OR r0.number = ${String(room)})` : sql``}
          ${like ? sql`AND (g.name ILIKE ANY(${like}::text[]) OR g0.name ILIKE ANY(${like}::text[]) OR x.s->>'organization' ILIKE ANY(${like}::text[]) OR x.s->>'label' ILIKE ANY(${like}::text[])
              OR h.old_row->>'organization' ILIKE ANY(${like}::text[]) OR h.old_row->>'label' ILIKE ANY(${like}::text[]))` : sql``}
          ${by ? sql`AND h.changed_by ILIKE ${contains(by)}` : sql``}
          ${action ? sql`AND h.action = ${String(action)}` : sql``}
          ${became ? sql`AND h.new_row->>'status' = ${String(became)} AND h.old_row->>'status' IS DISTINCT FROM ${String(became)}` : sql``}
        ORDER BY h.id DESC LIMIT ${cap}`;
      const changes = rows.map((row) => {
        const s = row.new_row ?? row.old_row;
        const [check_in, check_out] = stayOf(s);
        const told = describeChange({ action: row.action, old_row: row.old_row, new_row: row.new_row, status: s.status });
        return {
          id: row.id, at: row.at, by: displayName(row.changed_by) || null, did: told?.verb ?? 'saved it with nothing changed', kind: told?.kind,
          booking_id: row.booking_id, still_there: Boolean(row.live_id), who: row.who, room: row.room, check_in, check_out, status: s.status,
          changed: row.action === 'update' ? changedFields(row) : undefined,
        };
      });
      return { from: a ?? 'the beginning', to: z, count: changes.length, truncated: rows.length === cap, changes };
    },
  },
  {
    name: 'list_companies',
    description: 'The companies (organizations) on guests and bookings, with how many guests and stays each has and its colour.',
    parameters: { type: 'OBJECT', properties: { name: { type: 'STRING', description: 'Part of the name (default all)' } } },
    async run({ name }) {
      const companies = await listCompanies(name);
      return { count: companies.length, companies: companies.slice(0, 100) };
    },
  },
  {
    name: 'find_duplicate_guests',
    description: 'Guests who may be the same person because their names match (Z B, Z.B. and ZB), grouped. They can be put together with merge_guests.',
    parameters: { type: 'OBJECT', properties: {} },
    async run() {
      const groups = await duplicateGuests();
      return { count: groups.length, groups: groups.map((g) => g.guests.map(({ id, name, organization, stays }) => ({ id, name, organization, stays }))) };
    },
  },
  {
    name: 'list_saved_views',
    description: 'The saved views (named filters) of the Bookings and Guests lists.',
    parameters: { type: 'OBJECT', properties: {} },
    async run() {
      return { views: (await loadViews()).map(({ page, name, params }) => ({ page, name, filters: params })) };
    },
  },
  {
    name: 'list_guests',
    description:
      'The guest book: each guest with their organization, how many stays they have had, their first and last stay, and when they were added. Use it for "who are our repeat guests", "how many guests do we have", "which guests came most", "guests from Zee Bangla". Phone numbers and emails are included only when include_contact is true, which you should set only when the person asks for them.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Part of a name or organization (initials such as ZB work)' },
        repeat_only: { type: 'BOOLEAN', description: 'Only guests with more than one stay' },
        notes: { type: 'STRING', description: 'Words to find inside the notes about the guest' },
        with_notes: { type: 'BOOLEAN', description: 'Only guests who have a note' },
        include_contact: { type: 'BOOLEAN', description: 'Also give phone and email' },
        include_deleted: { type: 'BOOLEAN', description: 'List only the DELETED guests (to restore one, or to undo a merge)' },
        limit: { type: 'INTEGER', description: 'At most 100 (default 30)' },
      },
    },
    async run({ name, repeat_only, notes, with_notes, include_contact, include_deleted, limit }) {
      const like = name ? await searchTerms(name) : null;
      const cap = Math.max(1, Math.min(100, Number(limit) || 30));
      const rows = await sql`
        SELECT g.id, g.name, g.organization, g.notes, g.phone, g.email,
               to_char(g.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS added_on,
               to_char(g.deleted_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS deleted_on, g.deleted_by,
               count(b.id)::int AS stays, min(lower(b.stay))::text AS first_check_in, max(upper(b.stay))::text AS last_check_out
        FROM guests g LEFT JOIN bookings b ON b.guest_id = g.id AND ${LIVE}
        WHERE ${include_deleted ? sql`g.deleted_at IS NOT NULL` : sql`g.deleted_at IS NULL`} AND ${like ? sql`(g.name ILIKE ANY(${like}::text[]) OR g.organization ILIKE ANY(${like}::text[]))` : sql`TRUE`}
          ${with_notes ? sql`AND btrim(COALESCE(g.notes, '')) <> ''` : sql``}
          ${notes ? sql`AND g.notes ILIKE ${contains(notes)}` : sql``}
        GROUP BY g.id
        ${repeat_only ? sql`HAVING count(b.id) > 1` : sql``}
        ORDER BY max(upper(b.stay)) DESC NULLS LAST, g.name LIMIT ${cap}`;
      const [{ total }] = await sql`SELECT count(*)::int AS total FROM guests WHERE deleted_at IS NULL`;
      return {
        total_guests_in_book: total, count: rows.length, truncated: rows.length === cap,
        guests: rows.map(({ phone, email, deleted_on, deleted_by, ...rest }) => ({
          ...rest,
          ...(include_contact ? { phone, email } : {}),
          ...(include_deleted ? { deleted_on, deleted_by: displayName(deleted_by) || null } : {}),
        })),
      };
    },
  },
  {
    name: 'list_rooms',
    description: 'Every room with its floor, whether it is in use, who is in it today (and until when), and when the next stay in it starts. Use it for "which rooms are occupied now", "who is in which room", "when is room 105 next taken".',
    parameters: { type: 'OBJECT', properties: {} },
    async run() {
      const t = todayIST();
      const rows = await sql`
        SELECT r.number, r.active, left(r.number, 1) AS floor,
               cur.who AS in_room_today, cur.id AS booking_id, cur.notes, cur.status AS today_status, cur.check_out AS leaves_on, nxt.check_in AS next_arrival
        FROM rooms r
        LEFT JOIN LATERAL (
          SELECT COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who, b.id, b.notes, b.status, upper(b.stay)::text AS check_out
          FROM bookings b LEFT JOIN guests g ON g.id = b.guest_id
          WHERE b.room_id = r.id AND ${LIVE} AND b.stay @> ${t}::date LIMIT 1) cur ON true
        LEFT JOIN LATERAL (
          SELECT lower(b.stay)::text AS check_in FROM bookings b
          WHERE b.room_id = r.id AND ${LIVE} AND lower(b.stay) > ${t}::date ORDER BY lower(b.stay) LIMIT 1) nxt ON true
        ORDER BY r.number`;
      return { today: t, rooms: rows, occupied_today: rows.filter((r) => r.in_room_today).length, total_rooms: rows.filter((r) => r.active).length };
    },
  },
  {
    name: 'property_settings',
    description: 'The app\'s settings: default check-in and check-out times, default calendar span and the like. Use it for "what is our usual check-out time".',
    parameters: { type: 'OBJECT', properties: {} },
    async run() {
      const [row] = await sql`SELECT value, to_char(updated_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS updated FROM settings WHERE key = 'app'`;
      return { settings: mergeSettings(row?.value), last_changed: row?.updated ?? 'never: these are the defaults' };
    },
  },
  {
    name: 'change_booking',
    description:
      'Move or change an EXISTING booking: shift it (or its whole group of rooms booked together) to other dates, give it new check-in / check-out dates, or move it to another room. It is TWO STEPS like book_stay. Step 1: call it WITHOUT confirmed. It checks that everything fits and returns a summary of what will change. Tell the person that summary in plain words and ask "Shall I make the change?". Step 2: only after they answer yes, call it again with exactly the same arguments and confirmed true. Get booking_id from list_bookings first. Use whole_group true to move every room booked together (shift_days or new dates apply to all of them). new_room moves one booking only and cannot be combined with whole_group. To delete a booking use delete_booking, and to cancel one use set_booking_status.',
    parameters: {
      type: 'OBJECT',
      properties: {
        booking_id: { type: 'INTEGER', description: 'The booking, by the id list_bookings returns (any one booking of a group will do)' },
        whole_group: { type: 'BOOLEAN', description: 'true: change every live booking in the same group (rooms booked together)' },
        shift_days: { type: 'INTEGER', description: 'Move the stay this many days later (negative: earlier), keeping its length' },
        new_check_in: { type: 'STRING', description: 'New check-in date, YYYY-MM-DD' },
        new_check_out: { type: 'STRING', description: 'New check-out date, YYYY-MM-DD' },
        new_room: { type: 'STRING', description: 'Room number to move this one booking to, for example 204' },
        confirmed: { type: 'BOOLEAN', description: 'true ONLY after the person said yes to the summary' },
      },
      required: ['booking_id'],
    },
    async run(args, ctx = {}) {
      const id = Number(args.booking_id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Which booking? Look it up with list_bookings first.');
      const [one] = await sql`SELECT id, group_id FROM bookings WHERE id = ${id} AND deleted_at IS NULL`;
      if (!one) throw new HttpError(404, `There is no live booking ${id}. It may be deleted.`);
      const targets = await sql`
        SELECT b.id, b.room_id, r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who,
               lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out
        FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
        WHERE b.deleted_at IS NULL AND ${args.whole_group && one.group_id ? sql`b.group_id = ${one.group_id} AND b.status NOT IN ('cancelled', 'checked_out')` : sql`b.id = ${id}`}
        ORDER BY r.number`;
      const shift = Number.isInteger(args.shift_days) ? args.shift_days : 0;
      if (!shift && !args.new_check_in && !args.new_check_out && !args.new_room) {
        throw new HttpError(400, 'What should change? Ask for new dates, a number of days to shift, or a new room.');
      }
      if (args.new_room && targets.length > 1) throw new HttpError(400, 'A room change moves one booking at a time. Ask which room of the group to move.');
      let newRoom = null;
      if (args.new_room) {
        [newRoom] = await sql`SELECT id, number FROM rooms WHERE active AND number = ${String(args.new_room).trim()}`;
        if (!newRoom) throw new HttpError(400, `There is no active room ${args.new_room}`);
      }
      const plan = targets.map((t) => {
        let a = shift ? addDays(t.check_in, shift) : t.check_in;
        let b = shift ? addDays(t.check_out, shift) : t.check_out;
        if (args.new_check_in) a = parseDate(args.new_check_in, 'new_check_in');
        if (args.new_check_out) b = parseDate(args.new_check_out, 'new_check_out');
        if (b <= a) throw new HttpError(400, 'The check-out must be after the check-in');
        return { id: t.id, who: t.who, room_from: t.room, room_to: newRoom?.number ?? t.room, room_id: newRoom?.id ?? t.room_id, from: `${t.check_in} to ${t.check_out}`, to: `${a} to ${b}`, a, b };
      });
      const ids = plan.map((p) => p.id);
      for (const p of plan) {
        const taken = await sql`
          SELECT b.id FROM bookings b
          WHERE ${LIVE} AND b.room_id = ${p.room_id} AND b.id <> ALL(${ids}::int[]) AND b.stay && daterange(${p.a}::date, ${p.b}::date, '[)')`;
        if (taken.length) {
          const free = (await freeRooms(p.a, p.b)).map((r) => r.number);
          throw new HttpError(409, `Room ${p.room_to} is already booked or on hold on ${p.to}. Free rooms for those dates: ${free.join(', ') || 'none'}.`);
        }
      }
      // Stays of this change must not land on each other either (two stays of one room, both given the same new dates).
      for (let i = 0; i < plan.length; i++) {
        for (let j = i + 1; j < plan.length; j++) {
          const x = plan[i];
          const y = plan[j];
          if (x.room_id === y.room_id && x.a < y.b && y.a < x.b) {
            throw new HttpError(409, `Two stays of room ${x.room_to} would land on the same days (${x.to}). Move them one at a time, or by a number of days instead of new dates.`);
          }
        }
      }
      const summary = { changes: plan.map(({ id: bid, who, room_from, room_to, from, to }) => ({ booking_id: bid, guest: who, room_from, room_to, stay_from: from, stay_to: to })) };
      if (args.confirmed !== true) {
        return { needs_confirmation: true, summary, next_step: 'Nothing is changed yet. The app shows the person this summary with the buttons, so do not repeat it: ask only "Shall I make the change?". Only after they say yes, call change_booking again with the same arguments and confirmed true.' };
      }
      if (!ctx.userConfirms) throw new HttpError(400, 'The person has not said yes to the summary yet, so nothing was changed. Show them the summary and ask them to confirm.');
      if (ctx.booked?.length) throw new HttpError(400, 'A booking was already made or changed in this answer. Ask the person before doing another.');
      const by = ctx.by ?? 'assistant';
      const apply = async (db) => {
        // Moving later: the last stay first, so a stay never lands on one that has not moved yet.
        const order = [...plan].sort((x, y) => (shift > 0 ? y.a.localeCompare(x.a) : x.a.localeCompare(y.a)));
        for (const p of order) {
          await db`UPDATE bookings SET stay = daterange(${p.a}::date, ${p.b}::date, '[)'), room_id = ${p.room_id}, updated_by = ${by} WHERE id = ${p.id}`;
        }
      };
      if (ctx.db) await apply(ctx.db);
      else await sql.begin(apply);
      ctx.booked?.push(...ids);
      return { changed: true, summary, next_step: 'Tell the person it is done, in one short sentence. Do not change anything else unless they ask.' };
    },
  },
  {
    name: 'book_stay',
    description:
      'Make a booking or a hold from details the person gave. It is TWO STEPS. Step 1: call it WITHOUT confirmed. It checks the rooms are free and returns a summary. Show that summary to the person in plain words and ask "Shall I book it?". Step 2: only after they answer yes, call it again with exactly the same details and confirmed set to true. Never set confirmed to true on your own, and never guess a detail: ask for anything missing. It needs the room numbers, check_in and check_out; a confirmed booking also needs the guest name; a hold (status on_hold) may have just a label. If the person only said how many rooms, use check_availability or find_room_block first to choose them. It can only create: to change, delete or cancel a booking use the other tools.',
    parameters: {
      type: 'OBJECT',
      properties: {
        rooms: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Room numbers, for example ["204", "205"]' },
        ...dateProps,
        status: { type: 'STRING', description: 'confirmed (default) or on_hold' },
        guest_name: { type: 'STRING', description: 'The guest, for a confirmed booking' },
        phone: { type: 'STRING', description: 'Guest phone, if given' },
        email: { type: 'STRING', description: 'Guest email, if given' },
        organization: { type: 'STRING', description: 'Company or group, if given' },
        label: { type: 'STRING', description: 'A short title, mainly for a hold' },
        adults: { type: 'INTEGER', description: 'Adults in total over all the rooms (default one per room)' },
        children: { type: 'INTEGER', description: 'Children in total (default 0)' },
        notes: { type: 'STRING', description: 'Any notes the person asked to save' },
        channel: { type: 'STRING', description: 'Direct, Phone, Email, Website, Walk-in or Agent (default Direct)' },
        rate_plan: { type: 'STRING', description: 'EP, CP, MAP or AP (default EP)' },
        confirmed: { type: 'BOOLEAN', description: 'true ONLY after the person said yes to the summary' },
      },
      required: ['rooms', 'check_in', 'check_out'],
    },
    async run(args, ctx = {}) {
      const { check_in, check_out, status = 'confirmed', guest_name, phone, email, organization, label, notes, channel, rate_plan, confirmed } = args;
      const [a, b] = range(check_in, check_out);
      if (status !== 'confirmed' && status !== 'on_hold') throw new HttpError(400, 'status must be confirmed or on_hold');
      const numbers = [...new Set((Array.isArray(args.rooms) ? args.rooms : []).map((r) => String(r).trim()).filter(Boolean))];
      if (!numbers.length) throw new HttpError(400, 'Which rooms? Ask the person, or look for free rooms first.');
      if (numbers.length > 20) throw new HttpError(400, 'At most 20 rooms in one booking');
      const name = String(guest_name ?? '').trim();
      if (status === 'confirmed' && !name) throw new HttpError(400, "A confirmed booking needs the guest's name. Ask for it, or offer to put the room on hold instead.");
      if (status === 'on_hold' && !name && !String(label ?? '').trim() && !String(organization ?? '').trim()) {
        throw new HttpError(400, 'A hold needs a name, a label or an organization so it can be recognised. Ask for one.');
      }

      const found = await sql`SELECT id, number FROM rooms WHERE active AND number = ANY(${numbers}::text[]) ORDER BY number`;
      const missing = numbers.filter((n) => !found.some((r) => r.number === n));
      if (missing.length) throw new HttpError(400, `There is no active room ${missing.join(', ')}`);
      const taken = await sql`
        SELECT DISTINCT r.number FROM bookings b JOIN rooms r ON r.id = b.room_id
        WHERE ${LIVE} AND r.number = ANY(${numbers}::text[]) AND b.stay && daterange(${a}::date, ${b}::date, '[)') ORDER BY r.number`;
      if (taken.length) {
        const free = (await freeRooms(a, b)).map((r) => r.number);
        throw new HttpError(409, `Room ${taken.map((r) => r.number).join(', ')} is already booked or on hold on those dates. Free rooms for ${a} to ${b}: ${free.join(', ') || 'none'}.`);
      }

      // Names are not unique: reuse the guest when exactly one has this name, ask when several do, add a new one when none does.
      let guest = null;
      let guestNote = 'no guest (a hold)';
      if (name) {
        const same = await sql`SELECT id, name, phone, organization FROM guests WHERE deleted_at IS NULL AND lower(name) = lower(${name}) ORDER BY id`;
        if (same.length > 1) {
          throw new HttpError(409, `${same.length} guests are called ${name} (${same.map((g) => [g.organization, g.phone].filter(Boolean).join(', ') || 'no details').join(' | ')}). Ask which one, or say it is a new guest.`);
        }
        if (same.length === 1) {
          guest = { id: same[0].id };
          guestNote = `existing guest ${same[0].name}`;
        } else {
          guest = { name, phone: phone || null, email: email || null, organization: organization || null };
          guestNote = `new guest ${name}`;
        }
      }
      const adults = Number.isInteger(args.adults) && args.adults > 0 ? args.adults : numbers.length;
      const children = Number.isInteger(args.children) && args.children >= 0 ? args.children : 0;
      const summary = {
        status, rooms: found.map((r) => r.number), check_in: a, check_out: b, nights: diffDays(a, b),
        guest: guestNote, label: label || null, organization: organization || null, adults, children,
        notes: notes || null, channel: channel || 'Direct', rate_plan: rate_plan || 'EP',
      };

      if (confirmed !== true) {
        return {
          needs_confirmation: true, summary,
          next_step: 'Nothing is booked yet. The app shows the person this summary with the buttons, so do not repeat it: ask only "Shall I book it?". Only after they say yes, call book_stay again with the same details and confirmed true.',
        };
      }
      if (!ctx.userConfirms) {
        throw new HttpError(400, 'The person has not said yes to the summary yet, so nothing was booked. Show them the summary and ask them to confirm.');
      }
      if (ctx.booked?.length) throw new HttpError(400, 'One booking was already made in this answer. Ask the person before making another.');

      const body = {
        room_ids: found.map((r) => r.id), check_in: a, check_out: b, status, adults, children,
        notes: notes || null, channel: channel || 'Direct', rate_plan: rate_plan || 'EP',
        label: label || null, organization: organization || null,
        ...(guest?.id ? { guest_id: guest.id } : guest ? { guest } : {}),
      };
      const rows = await createBookings(body, ctx.by ?? 'assistant', ctx.db); // ctx.db is only set by tests, to run inside a transaction that is rolled back
      ctx.booked?.push(...rows.map((r) => r.id));
      return {
        booked: true, summary, booking_ids: rows.map((r) => r.id),
        next_step: 'Tell the person it is done, in one short sentence with the rooms, the dates and the guest. Do not book anything else unless they ask.',
      };
    },
  },
  {
    name: 'restore_booking',
    description:
      'Bring back a booking that was DELETED by accident. It is TWO STEPS like book_stay. Step 1: find the deleted booking with list_bookings (include deleted) and call this WITHOUT confirmed. It checks the room is still free for those days and returns what will come back, who deleted it and when. Tell the person that in plain words and ask "Shall I bring it back?". Step 2: only after they answer yes, call it again with exactly the same arguments and confirmed true. Use whole_group true to bring back every room that was deleted together. Holds deleted in the app itself are gone for good; holds you deleted can come back. A cancelled booking is not deleted: re-open it with set_booking_status.',
    parameters: {
      type: 'OBJECT',
      properties: {
        booking_id: { type: 'INTEGER', description: 'The deleted booking, by the id list_bookings returns (any one of a group will do)' },
        whole_group: { type: 'BOOLEAN', description: 'true: bring back every deleted booking of the same group (rooms booked together)' },
        confirmed: { type: 'BOOLEAN', description: 'true ONLY after the person said yes to the summary' },
      },
      required: ['booking_id'],
    },
    async run(args, ctx = {}) {
      const id = Number(args.booking_id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Which booking? Look it up with list_bookings (include deleted) first.');
      const [one] = await sql`SELECT id, group_id, deleted_at FROM bookings WHERE id = ${id}`;
      if (!one) throw new HttpError(404, `There is no booking ${id}. A hold deleted in the app itself is removed for good and cannot be restored.`);
      if (!one.deleted_at) throw new HttpError(409, `Booking ${id} is not deleted, so there is nothing to bring back.`);
      const targets = await sql`
        SELECT b.id, b.room_id, r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who,
               lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out, b.status, b.deleted_by,
               to_char(b.deleted_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS deleted_on
        FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
        WHERE b.deleted_at IS NOT NULL AND ${args.whole_group && one.group_id ? sql`b.group_id = ${one.group_id}` : sql`b.id = ${id}`}
        ORDER BY r.number`;
      const ids = targets.map((t) => t.id);
      for (const t of targets) {
        const taken = await sql`
          SELECT b.id FROM bookings b
          WHERE ${LIVE} AND b.room_id = ${t.room_id} AND b.stay && daterange(${t.check_in}::date, ${t.check_out}::date, '[)')`;
        if (taken.length) {
          const free = (await freeRooms(t.check_in, t.check_out)).map((r) => r.number);
          throw new HttpError(409, `Room ${t.room} has been booked or put on hold for ${t.check_in} to ${t.check_out} since it was deleted, so it cannot come back as it was. Free rooms for those dates: ${free.join(', ') || 'none'}.`);
        }
      }
      const summary = { bring_back: targets.map((t) => ({ booking_id: t.id, guest: t.who, room: t.room, stay_from: t.check_in, stay_to: t.check_out, status: t.status, deleted_by: t.deleted_by, deleted_on: t.deleted_on })) };
      if (args.confirmed !== true) {
        return { needs_confirmation: true, summary, next_step: 'Nothing is restored yet. The app shows the person this summary with the buttons, so do not repeat it: ask only "Shall I bring it back?". Only after they say yes, call restore_booking again with the same arguments and confirmed true.' };
      }
      if (!ctx.userConfirms) throw new HttpError(400, 'The person has not said yes to the summary yet, so nothing was restored. Show them the summary and ask them to confirm.');
      if (ctx.booked?.length) throw new HttpError(400, 'A booking was already made or changed in this answer. Ask the person before doing another.');
      const by = ctx.by ?? 'assistant';
      const apply = (db) => db`UPDATE bookings SET deleted_at = NULL, deleted_by = NULL, updated_by = ${by} WHERE id = ANY(${ids}::int[]) AND deleted_at IS NOT NULL`;
      if (ctx.db) await apply(ctx.db);
      else await sql.begin(apply);
      ctx.booked?.push(...ids);
      return { restored: true, summary, next_step: 'Tell the person it is back on the calendar, in one short sentence. Do not change anything else unless they ask.' };
    },
  },
  ...ACTION_TOOLS,
];

import sql from '../../lib/db';
import { route } from '../../lib/api';
import { autoCheckout } from '../../lib/autoCheckout';

// GET /api/changes?v=<version>   { v }, plus `items` (other people's booking changes) when the version differs from the one sent.
// Every open screen asks this every few seconds (components/Live.js) instead of holding a socket open, so it has to be cheap:
// bookings are followed through booking_history (every write is logged there), and the small tables through Postgres's xmin,
// which changes whenever a row is rewritten.
async function changes(req, res) {
  await autoCheckout(); // throttled to once a minute; a screen that is only polling still sees check-outs happen
  const [row] = await sql`
    SELECT concat_ws('-',
      (SELECT count(*) || '.' || COALESCE(max(id), 0) FROM booking_history),
      (SELECT count(*) || '.' || COALESCE(sum(xmin::text::bigint), 0) FROM guests),
      (SELECT count(*) || '.' || COALESCE(sum(xmin::text::bigint), 0) FROM rooms),
      (SELECT count(*) || '.' || COALESCE(sum(xmin::text::bigint), 0) FROM settings)
    ) AS v
  `;
  res.setHeader('Cache-Control', 'no-store');
  if (req.query.v === row.v) return res.status(200).json({ v: row.v });
  res.status(200).json({ v: row.v, items: await notifications(req.headers['x-staff-name']?.toString().trim()) });
}

// The last week's booking changes made by anyone but `me` (their own, including what the assistant did for them, are left out,
// and so are automatic check-outs). Rooms changed together become one item.
async function notifications(me) {
  if (!me) return []; // sign-in is off: there is no telling people apart
  const rows = await sql`
    WITH h AS (
      SELECT id, booking_id, changed_at, changed_by, action, old_row, new_row, COALESCE(new_row, old_row) AS j
      FROM booking_history
      WHERE changed_at > now() - interval '7 days'
        AND changed_by IS NOT NULL
        AND changed_by <> 'Automatic check-out'
        AND regexp_replace(changed_by, ' [(]assistant[)]$', '') <> ${me}
      ORDER BY id DESC
      LIMIT 100
    )
    SELECT h.id, h.changed_at, h.changed_by, h.action, h.booking_id,
           h.old_row, h.new_row, h.j->>'status' AS status, h.j->>'group_id' AS group_id,
           now_b.id AS live_id, lower(now_b.stay)::text AS live_check_in,
           r.number AS room, (h.j->>'adults')::int AS adults, (h.j->>'children')::int AS children,
           COALESCE(g.name, NULLIF(h.j->>'label', ''), NULLIF(h.j->>'organization', '')) AS who,
           lower((h.j->>'stay')::daterange)::text AS check_in,
           upper((h.j->>'stay')::daterange)::text AS check_out,
           upper((h.j->>'stay')::daterange) - lower((h.j->>'stay')::daterange) AS nights
    FROM h
    LEFT JOIN bookings now_b ON now_b.id = h.booking_id AND now_b.deleted_at IS NULL -- as it is today: gone ones cannot be opened
    LEFT JOIN rooms r ON r.id = (h.j->>'room_id')::int
    LEFT JOIN guests g ON g.id = (h.j->>'guest_id')::int
    ORDER BY h.id DESC
  `;

  const items = new Map();
  for (const row of rows) {
    const what = describeChange(row);
    if (!what) continue; // saved with nothing anyone would notice
    const { kind, verb } = what;
    const at = new Date(row.changed_at);
    // Same person, same action, same group of rooms, within the same half minute: one item.
    const key = [row.changed_by, verb, row.group_id ?? row.booking_id, Math.floor(at.getTime() / 30_000)].join('|');
    let item = items.get(key);
    if (!item) {
      item = {
        id: row.id, at, by: row.changed_by, kind, verb, open: null, who: row.who, rooms: [], check_in: row.check_in, check_out: row.check_out,
        adults: 0, children: 0, nights: 0, counted: new Set(),
      };
      items.set(key, item);
    }
    if (item.counted.has(row.booking_id)) continue; // the same room changed twice
    item.counted.add(row.booking_id);
    if (row.live_id && !item.open) item.open = { id: row.live_id, check_in: row.live_check_in };
    if (row.room && !item.rooms.includes(row.room)) item.rooms.push(row.room);
    // Rooms booked together count the guests and nights of all of them, as everywhere else.
    item.adults += row.adults ?? 0;
    item.children += row.children ?? 0;
    item.nights += row.nights ?? 0;
  }
  return [...items.values()].slice(0, 30).map(({ counted, ...item }) => ({ ...item, rooms: item.rooms.sort() }));
}

// Booking columns, in the words staff use for them. Anything not here (who saved it, when, the group) is not a change to tell.
const FIELDS = {
  guest_id: 'name', label: 'name', stay: 'dates', room_id: 'room', adults: 'guests', children: 'guests',
  check_in_time: 'times', check_out_time: 'times', organization: 'company', notes: 'notes', rate_plan: 'plan', channel: 'source', color: 'colour',
};
const ICON_FOR = { name: 'name', dates: 'dates', room: 'room', guests: 'guests' };

const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// { kind (picks the icon), verb (the words after the person's name) }, or null when there is nothing to tell.
function describeChange({ action, old_row: was, new_row: now, status }) {
  const hold = status === 'on_hold';
  const as = (kind, verb = kind) => ({ kind, verb });
  if (action === 'insert') return as(hold ? 'placed a hold' : 'made a booking');
  if (action === 'delete') return as(hold ? 'removed a hold' : 'deleted a booking');
  if (action === 'restore') return as('restored a booking');
  if (was.status !== now.status) {
    if (was.status === 'on_hold' && status === 'confirmed') return as('confirmed a hold');
    if (status === 'cancelled') return as('cancelled a booking');
    if (status === 'checked_in') return as('checked a guest in');
    if (status === 'checked_out') return as('checked a guest out');
    if (hold) return as('placed a hold', 'put a booking on hold');
    return as('updated a booking', 'changed the status');
  }
  const changed = [...new Set(Object.keys(FIELDS).filter((key) => String(was[key] ?? '') !== String(now[key] ?? '')).map((key) => FIELDS[key]))];
  if (!changed.length) return null;
  const kind = (changed.length === 1 && ICON_FOR[changed[0]]) || (hold ? 'updated a hold' : 'updated a booking');
  return as(kind, `changed ${listed(changed)}${hold ? ' on a hold' : ''}`);
}

export default route({ GET: changes });

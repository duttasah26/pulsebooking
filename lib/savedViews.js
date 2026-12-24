import sql from './db';
import { HttpError } from './api';

// Saved custom views for the Bookings and Guests screens. They live in the database (settings table, key 'views'), so every
// device and every member of staff sees the same views and a cleared browser loses nothing. No migration is needed: the
// settings table already exists.
//   a view: { id, page: 'bookings' | 'guests', name, params: { key: 'value' } }
// params is the page's own URL state (tab, sort, filters, columns, density, search), kept as plain text values.
const KEY = 'views';
const PAGES = ['bookings', 'guests'];
export const MAX_VIEWS = 40;

export async function loadViews() {
  const [row] = await sql`SELECT value FROM settings WHERE key = ${KEY}`;
  return Array.isArray(row?.value?.views) ? row.value.views : [];
}

export async function saveViews(views, db = sql) {
  await db`
    INSERT INTO settings (key, value) VALUES (${KEY}, ${db.json({ views })})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
}

export function cleanView(input) {
  const name = String(input?.name ?? '').trim().slice(0, 40);
  if (!name) throw new HttpError(400, 'Give the view a name');
  if (!PAGES.includes(input?.page)) throw new HttpError(400, 'page must be bookings or guests');
  const params = {};
  for (const [k, v] of Object.entries(input?.params ?? {})) {
    if (!/^[a-z0-9_]{1,16}$/i.test(k)) continue;
    if (typeof v !== 'string' || v === '') continue;
    params[k] = v.slice(0, 200);
  }
  return { name, page: input.page, params };
}

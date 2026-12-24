import sql from './db';
import { HttpError, parseColor } from './api';

// Companies are the organizations typed on guests and bookings (there is no separate table, so no migration). A company's preset
// colour is kept in the settings table under the key 'companies':  { colors: { "<lowercase name>": "<palette key or #hex>" } }.
// Setting a colour also gives it to the company's guests (so their bookings take it on the calendar); a guest's own colour, set
// by hand on the guest, is left alone.
// A company is told apart by its name with capitals and repeated spaces ignored, the same way in every query below.
const KEY = 'companies';
const norm = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');
const keyOf = (name) => norm(name).toLowerCase();
const SQL_KEY = (column) => sql`lower(regexp_replace(trim(${column}), '\\s+', ' ', 'g'))`;

async function loadColors(db = sql) {
  const [row] = await db`SELECT value FROM settings WHERE key = ${KEY}`;
  return row?.value?.colors ?? {};
}

// Every company, A to Z, with how many guests and stays it has and its preset colour: [{ name, color, guests, stays }].
export async function listCompanies(query) {
  const q = norm(query);
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%` : '%';
  const [rows, colors] = await Promise.all([
    sql`
      WITH org AS (
        SELECT regexp_replace(trim(organization), '\\s+', ' ', 'g') AS name, id AS guest_id, NULL::int AS booking_id FROM guests WHERE deleted_at IS NULL AND trim(coalesce(organization, '')) <> ''
        UNION ALL
        SELECT regexp_replace(trim(organization), '\\s+', ' ', 'g'), guest_id, id FROM bookings WHERE deleted_at IS NULL AND trim(coalesce(organization, '')) <> ''
      )
      SELECT min(name) AS name, count(DISTINCT guest_id)::int AS guests, count(booking_id)::int AS stays
      FROM org WHERE name ILIKE ${like}
      GROUP BY lower(name) ORDER BY lower(min(name))`,
    loadColors(),
  ]);
  return rows.map((r) => ({ ...r, color: colors[keyOf(r.name)] ?? null }));
}

export const companyColor = async (name) => (await loadColors())[keyOf(name)] ?? null;

// color null = no preset colour. db: the connection (a transaction, when the assistant makes the change).
export async function setCompanyColor(input, value, db = sql) {
  const name = norm(input);
  if (!name) throw new HttpError(400, 'Which company?');
  const color = parseColor(value);
  const key = keyOf(name);
  const old = (await loadColors(db))[key] ?? null;
  // One key is changed inside the stored JSON (not the whole blob rewritten), so two people setting two companies at once cannot undo each other.
  if (color) {
    await db`
      INSERT INTO settings (key, value) VALUES (${KEY}, ${db.json({ colors: { [key]: color } })})
      ON CONFLICT (key) DO UPDATE SET value = jsonb_set(coalesce(settings.value, '{}'::jsonb), ARRAY['colors', ${key}::text], to_jsonb(${color}::text), true), updated_at = now()`;
  } else {
    await db`UPDATE settings SET value = value #- ARRAY['colors', ${key}::text], updated_at = now() WHERE key = ${KEY}`;
  }
  // Guests who had no colour (or the old preset) take the new one.
  await db`
    UPDATE guests SET color = ${color}::text
    WHERE ${SQL_KEY(sql`organization`)} = ${key} AND (color IS NULL OR color IS NOT DISTINCT FROM ${old}::text)`;
  return { name, color };
}

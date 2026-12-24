import sql from '../../../lib/db';
import { route } from '../../../lib/api';

// GET /api/guests/light: every guest that is not deleted, with only what the guest picker shows and searches, latest stay first.
// The picker searches this in the browser. `more` says the hotel has more guests than the cap, and the picker then asks the server.
const CAP = 5000;

async function list(req, res) {
  const rows = await sql`
    SELECT g.id, g.name, g.phone, g.email, g.organization, g.color,
           count(b.id) AS stays,
           max(lower(b.stay))::text AS last_check_in
    FROM guests g
    LEFT JOIN bookings b ON b.guest_id = g.id AND b.deleted_at IS NULL
    WHERE g.deleted_at IS NULL
    GROUP BY g.id
    ORDER BY max(lower(b.stay)) DESC NULLS LAST, lower(g.name), g.id
    LIMIT ${CAP + 1}
  `;
  res.status(200).json({ guests: rows.slice(0, CAP), more: rows.length > CAP });
}

export default route({ GET: list });

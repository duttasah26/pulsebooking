// Booking columns, in the words staff use for them. Anything not here (who saved it, when, the group) is not a change to tell.
const FIELDS = {
  guest_id: 'name', label: 'name', stay: 'dates', room_id: 'room', adults: 'guests', children: 'guests',
  check_in_time: 'times', check_out_time: 'times', organization: 'company', notes: 'notes', rate_plan: 'plan', channel: 'source', color: 'colour',
};
const ICON_FOR = { name: 'name', dates: 'dates', room: 'room', guests: 'guests' };

const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

// { kind (picks the icon), verb (the words after the person's name) }, or null when there is nothing to tell.
export function describeChange({ action, old_row: was, new_row: now, status }) {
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

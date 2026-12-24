/*
  What the assistant's answers show besides words: a part of the app drawn from what a tool returned (components/assistant/AnswerPart.js draws it).
  The model never writes a part. It ends its answer with [[list]] (or [[list: 12, 15]] to show only those ids, [[list: arriving]] for one part of the arrivals) and the server builds the part
  from the last lookup, so every name, room and date in it comes from the database. A change waiting for a yes is always a 'confirm' part,
  whose button runs the change (POST /api/assistant { confirm }) without going back to the model.
    { type: 'bookings', groups: [{ title?, rows }] }     { type: 'changes', rows }     { type: 'guests', groups: [{ rows }] }
    { type: 'booking', row, facts }: one booking with all its details     { type: 'days', total, days: [{ day, free_rooms }] }
    { type: 'rooms', groups: [{ title, rows | numbers }] }     { type: 'facts', title, facts: [{ label, value }] }
    { type: 'confirm', title, yes, tone, stays, facts, action: { name, args } }
*/

// The last line of a merged guest's note is only for undoing the merge.
const clean = (note) => String(note ?? '').replace(/\n*\[merged into guest #\d+; before: [\s\S]*$/, '').trim() || null;

const bookingRow = (r) => ({
  id: r.id, rooms: [r.room], who: r.who, check_in: r.check_in, check_out: r.check_out, status: r.status,
  deleted: Boolean(r.deleted_on), group: r.group_id ?? null, notes: clean(r.notes) ? [{ rooms: [r.room], text: clean(r.notes) }] : [], guest_note: clean(r.guest_notes),
});

// Rooms booked together for the same days are one row, as in the Bookings list.
function gathered(rows) {
  const out = [];
  for (const row of rows.map(bookingRow)) {
    const same = row.group && out.find((o) => o.group === row.group && o.who === row.who && o.check_in === row.check_in && o.check_out === row.check_out && o.status === row.status && o.deleted === row.deleted);
    if (!same) out.push(row);
    else {
      same.rooms.push(...row.rooms);
      // Each room keeps its own note; the same words in several rooms are said once.
      for (const note of row.notes) {
        const twin = same.notes.find((n) => n.text === note.text);
        if (twin) twin.rooms.push(...note.rooms);
        else same.notes.push(note);
      }
    }
  }
  // A note of every room needs no room numbers.
  return out.map(({ group, ...row }) => ({ ...row, notes: row.notes.map((n) => (n.rooms.length === row.rooms.length ? { text: n.text } : n)) }));
}

const floorName = (n) => ({ 1: 'First Floor', 2: 'Second Floor', 3: 'Third Floor' })[n] ?? `Floor ${n}`;
const byFloor = (rows, numberOf) => {
  const floors = new Map();
  for (const row of rows) {
    const floor = String(numberOf(row))[0];
    floors.set(floor, [...(floors.get(floor) ?? []), row]);
  }
  return [...floors];
};

const guestRow = (g) => ({ id: g.id ?? g.guest_id, name: g.name, organization: g.organization ?? null, stays: g.stays?.total ?? g.stays ?? 0, note: clean(g.notes), deleted: Boolean(g.deleted_on) });
const only = (rows, ids, idOf = (r) => r.id) => (ids?.length ? rows.filter((r) => ids.includes(idOf(r))) : rows);
const bookings = (groups) => {
  const full = groups.filter((g) => g.rows.length);
  return full.length ? { type: 'bookings', groups: full } : null;
};

// Everything about one booking (its rooms added up) that its row does not say.
function bookingFacts(rows) {
  const [b] = rows;
  const sum = (key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
  const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : null);
  const all = (key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].join(', ');
  return [
    { label: 'Nights', value: b.nights },
    { label: 'Guests', value: [count(sum('adults'), 'adult', 'adults'), count(sum('children'), 'child', 'children')].filter(Boolean).join(', ') },
    { label: 'Company', value: all('organization') }, { label: 'Label', value: all('label') === b.who ? '' : all('label') },
    { label: 'Source', value: all('channel') }, { label: 'Plan', value: all('rate_plan') },
    { label: 'Booked by', value: all('booked_by') }, { label: 'Booked', value: b.booked_on },
    ...(b.deleted_on ? [{ label: 'Deleted by', value: b.deleted_by }, { label: 'Deleted', value: b.deleted_on }] : []),
  ].filter((f) => f.value && f.value !== b.who);
}

// One maker per lookup that can be shown as a list. Each gets the tool's result and the ids to keep (none: all).
const MAKERS = {
  list_bookings: (r, ids) => {
    const found = only(r.bookings, ids);
    const rows = gathered(found);
    if (rows.length === 1) return { type: 'booking', row: rows[0], facts: bookingFacts(found) };
    const part = bookings([{ rows }]);
    return part && r.only_with_notes ? { ...part, notes: true } : part;
  },
  arrivals_and_departures: (r, ids) => bookings([
    { title: 'Arriving', rows: gathered(only(r.arriving, ids)) },
    { title: 'Leaving', rows: gathered(only(r.leaving, ids)) },
    { title: 'Already Staying', rows: gathered(only(r.already_staying_since_before, ids)) },
    { title: 'Changing Rooms', rows: gathered(only(r.already_here_and_taking_another_room, ids)) },
  ]),
  booking_history: (r, ids) => {
    const wanted = only(r.changes, ids);
    return wanted.length ? { type: 'changes', rows: wanted.map(({ id, at, by, did, kind, booking_id, still_there, who, room, check_in, check_out, changed }) => ({ id, at, by, did, kind, booking_id, still_there, who, room, check_in, check_out, changed })) } : null;
  },
  list_guests: (r, ids) => (only(r.guests, ids).length ? { type: 'guests', groups: [{ rows: only(r.guests, ids).map(guestRow) }] } : null),
  find_contact: (r, ids) => (only(r.matches, ids, (g) => g.guest_id).length ? { type: 'guests', groups: [{ rows: only(r.matches, ids, (g) => g.guest_id).map(guestRow) }] } : null),
  find_duplicate_guests: (r) => (r.groups.length ? { type: 'guests', groups: r.groups.map((g) => ({ rows: g.map(guestRow) })) } : null),
  list_rooms: (r) => ({
    type: 'rooms',
    groups: byFloor(r.rooms.filter((x) => x.active), (x) => x.number).map(([f, rows]) => ({ title: floorName(f), rows: rows.map((x) => ({ number: x.number, who: x.in_room_today, until: x.leaves_on, next: x.next_arrival, note: clean(x.notes) })) })),
  }),
  check_availability: (r) => (r.free_rooms.length ? { type: 'rooms', groups: byFloor(r.free_rooms, (n) => n).map(([f, numbers]) => ({ title: floorName(f), numbers })) } : null),
  find_room_block: (r) => (r.options.length ? { type: 'rooms', groups: r.options.map((o) => ({ title: o.floor ? floorName(o.floor) : 'Several Floors', numbers: o.rooms })) } : null),
  free_rooms_by_day: (r) => ({ type: 'days', total: r.total_rooms, days: r.days }),
  month_summary: (r) => ({
    type: 'facts',
    facts: [
      { label: 'Occupancy', value: `${r.occupancy_percent}%` }, { label: 'Nights Booked', value: r.booked_room_nights },
      { label: 'Nights on Hold', value: r.held_room_nights }, { label: 'Nights Free', value: r.free_room_nights },
      { label: 'Arrivals', value: r.arrivals }, { label: 'Guests', value: r.guests.total },
    ],
  }),
};
export const SHOWABLE = Object.keys(MAKERS);

const CHOICES = /\[\[\s*choices\s*:\s*([^\]]*)\]\]/gi;
// Short answers the model offers to its own question, as buttons that only send their words. A yes is never one of them: that has its own card.
export function takeChoices(reply) {
  const found = [...reply.matchAll(CHOICES)][0];
  const options = (found?.[1] ?? '').split('|').map((o) => o.trim()).filter((o) => o && o.length <= 60 && !/^(yes|no|ok|okay|confirm|go ahead|do it)\b/i.test(o));
  return { text: reply.replace(CHOICES, '').trim(), choices: options.length > 1 ? [...new Set(options)].slice(0, 6) : null };
}

const TAG = /\[\[\s*list\s*(?::\s*([\w,\s]*))?\]\]/gi;

// The model's words and the part its [[list]] stands for. shown: the lookups of this answer, oldest first: [{ name, result }]. With a part, lines the model listed anyway are dropped (the part says them).
export function takePart(reply, shown) {
  const tag = [...reply.matchAll(TAG)][0];
  let text = reply.replace(TAG, '').trim();
  if (!tag || !shown.length) return { text, part: null };
  const ids = (tag[1] ?? '').split(',').map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0);
  const wanted = (tag[1] ?? '').toLowerCase().match(/arriving|leaving|staying|changing/g);
  // Named ids: the latest lookup that has them. No ids: the last lookup.
  let part = null;
  for (const { name, result } of ids.length ? [...shown].reverse() : shown.slice(-1)) part ??= MAKERS[name](result, ids);
  if (part?.type === 'bookings' && wanted && part.groups[0].title) part = bookings(part.groups.filter((g) => wanted.some((w) => g.title.toLowerCase().includes(w))));
  if (part) text = text.split('\n').filter((line) => !/^\s*(?:[-*•]|\d+[.)])\s+/.test(line)).join('\n').trim();
  return { text, part };
}

// ---- A change waiting for a yes ----

const CARDS = {
  book_stay: (s) => (s.status === 'on_hold' ? ['New Hold', 'Place Hold', 'hold'] : ['New Booking', 'Book']),
  change_booking: () => ['Change Booking', 'Save'],
  update_booking: () => ['Change Booking', 'Save'],
  restore_booking: () => ['Bring Back Booking', 'Restore'],
  delete_booking: () => ['Delete Booking', 'Delete', 'danger'],
  set_booking_status: (s) => ({
    cancelled: ['Cancel Booking', 'Cancel Booking', 'danger'], on_hold: ['Put on Hold', 'Put on Hold', 'hold'],
    checked_in: ['Check In', 'Check In'], checked_out: ['Check Out', 'Check Out'], confirmed: ['Confirm Booking', 'Confirm'],
  })[s.change_status?.[0]?.now],
  add_guest: () => ['New Guest', 'Add Guest'],
  edit_guest: () => ['Change Guest', 'Save'],
  delete_guest: () => ['Delete Guest', 'Delete', 'danger'],
  restore_guest: () => ['Bring Back Guest', 'Restore'],
  merge_guests: () => ['Merge Guests', 'Merge'],
  undo_guest_merge: () => ['Undo Merge', 'Undo Merge'],
  set_room_active: (s) => (s.now === 'retired' ? ['Retire Room', 'Retire', 'danger'] : ['Bring Back Room', 'Bring Back']),
  edit_room: () => ['Change Room', 'Save'],
  set_company_color: () => ['Company Colour', 'Save'],
  change_saved_view: (s) => (s.delete_view ? ['Delete View', 'Delete', 'danger'] : ['Saved View', 'Save']),
  update_settings: () => ['Settings', 'Save'],
};

const LABELS = {
  checkInTime: 'Check-in time', checkOutTime: 'Check-out time', autoCheckout: 'Auto check-out', defaultView: 'Opens with', defaultSpan: 'Days shown',
  guest_id: 'Guest', color: 'Colour', rate_plan: 'Plan', channel: 'Source', organization: 'Company', check_in_time: 'Check-in time', check_out_time: 'Check-out time',
  already_called_this: 'Guests with this name', merge_into_it: 'Merged into it', new_guest: 'Name', delete_guest: 'Guest', bring_back: 'Guest', delete_view: 'View', save_view: 'View',
};
const labelOf = (key) => LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ');
// Said by the title or the stays above, or only meant for the model.
const LEFT_OUT = new Set(['status', 'rooms', 'check_in', 'check_out', 'nights', 'now', 'note', 'changes', 'bookings', 'delete', 'change_status']);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '');
const ends = (stay) => { const [a, b] = String(stay ?? '').split(' to '); return isDate(a) && isDate(b) ? { check_in: a, check_out: b } : {}; };

export function confirmPart({ name, args, summary: s }) {
  const [title, yes, tone = 'primary'] = CARDS[name]?.(s) ?? ['Change', 'Save'];
  const stays = [];
  if (name === 'book_stay') stays.push({ rooms: s.rooms, who: s.guest === 'no guest (a hold)' ? s.label || s.organization : String(s.guest).replace(/^(new|existing) guest /, ''), check_in: s.check_in, check_out: s.check_out });
  for (const list of Object.values(s)) {
    if (!Array.isArray(list) || typeof list[0] !== 'object') continue;
    for (const x of list) {
      const moved = x.room_from !== undefined;
      const before = moved ? ends(x.stay_from) : isDate(x.stay_from) ? { check_in: x.stay_from, check_out: x.stay_to } : ends(x.stay);
      const after = moved ? { ...(x.stay_to !== x.stay_from ? ends(x.stay_to) : {}), ...(x.room_to !== x.room_from ? { room: x.room_to } : {}) } : null;
      stays.push({ rooms: [moved ? x.room_from : x.room], who: x.guest, ...before, ...(after && Object.keys(after).length ? { after } : {}) });
    }
  }
  const facts = Object.entries(s)
    .filter(([key, v]) => !LEFT_OUT.has(key) && v !== null && v !== undefined && v !== '' && v !== 0 && typeof v !== 'object')
    .filter(([key, v]) => !(name === 'book_stay' && (key === 'label' || key === 'organization') && v === stays[0]?.who)) // it is the name above
    .filter(([key]) => !(name === 'book_stay' && key === 'guest' && !String(s.guest).startsWith('new guest')))
    .map(([key, v]) => (name === 'book_stay' && key === 'guest' ? { label: 'New guest', value: String(v).replace(/^new guest /, '') } : { label: labelOf(key), value: v }));
  if (Array.isArray(s.details_filled_in) && s.details_filled_in.length) facts.push({ label: 'Details filled in', value: s.details_filled_in.join(', ') });
  if (s.changes && !Array.isArray(s.changes)) for (const [key, { was, now }] of Object.entries(s.changes)) facts.push({ label: labelOf(key), was: was ?? null, now: now ?? null });
  const { confirmed, ...rest } = args;
  return { type: 'confirm', title, yes, tone, stays, facts, action: { name, args: rest } };
}

// The same part in a few words, kept with the answer in the chat so the model knows later what "the second one" was.
export function partInWords(part) {
  if (!part) return '';
  const noted = (r) => [...(r.notes ?? []).map((n) => ` Note${n.rooms ? ` ${n.rooms.join('+')}` : ''}: ${n.text}`), ...(r.guest_note ? [` Note on the guest: ${r.guest_note}`] : [])].join('');
  const stay = (r) => `${r.rooms.join('+')} ${r.who}, ${r.check_in} to ${r.check_out}${r.status ? `, ${r.status}` : ''}${r.id ? ` (booking ${r.id})` : ''}${noted(r)}`;
  const lines = {
    bookings: () => part.groups.flatMap((g) => [...(g.title ? [`${g.title}:`] : []), ...g.rows.map(stay)]),
    booking: () => [stay(part.row), ...part.facts.map((f) => `${f.label}: ${f.value}`)],
    days: () => part.days.map((d) => `${d.day}: ${d.free_rooms} free`),
    changes: () => part.rows.map((r) => `${r.at} ${r.by ?? 'someone'} ${r.did}: room ${r.room}, ${r.who} (booking ${r.booking_id})`),
    guests: () => part.groups.flatMap((g) => g.rows.map((r) => `${r.name}, ${r.stays} stays (guest ${r.id})${r.note ? ` Note: ${r.note}` : ''}`)),
    rooms: () => part.groups.map((g) => `${g.title}: ${(g.numbers ?? g.rows.map((r) => `${r.number} ${r.who ?? 'free'}`)).join(', ')}`),
    facts: () => part.facts.map((f) => `${f.label}: ${f.value}`),
    confirm: () => [`Waiting for a yes: ${part.action.name} ${JSON.stringify(part.action.args)}`],
  }[part.type]();
  return `[Shown to the person:\n${lines.join('\n')}`.slice(0, 1500) + ']';
}

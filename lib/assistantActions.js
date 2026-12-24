import sql from './db';
import { randomUUID } from 'node:crypto';
import { HttpError, parseColor, parseTime } from './api';
import { COLOR_KEYS } from './colors';
import { companyColor, listCompanies, setCompanyColor } from './companies';
import { MAX_VIEWS, cleanView, loadViews, saveViews } from './savedViews';
import { VIEW_CHOICES, SPAN_CHOICES, mergeSettings, patchSettings } from './settings';

/*
  Everything the assistant can CHANGE besides booking a stay (book_stay), moving one (change_booking) and bringing one back (restore_booking),
  which live in assistantTools.js. Three rules hold for every tool here:
    1. TWO STEPS. The first call (no `confirmed`) only checks and returns a plain summary. The write happens only when the model calls
       again with confirmed true AND the server has checked that the person's latest message really is a yes (ctx.userConfirms).
    2. ONE CHANGE PER ANSWER. After a write, any other write in the same answer is refused, so the person is asked again.
    3. NOTHING IS LOST. Bookings and guests are only ever marked deleted (never removed), a merge keeps the merged guest (marked deleted, with a
       note of who they were and which stays moved), a cancelled stay stays on file, and every tool has a way back (restore_booking,
       restore_guest, undo_guest_merge, or the same tool with the old value, which each result lists as `was`).
  The app itself removes a deleted hold for good; here a deleted hold is only marked deleted too, so it can come back with restore_booking.
*/

const LIVE = sql`b.deleted_at IS NULL AND b.status <> 'cancelled'`;
const STATUSES = ['confirmed', 'on_hold', 'checked_in', 'checked_out', 'cancelled'];

// The shared two-step. `apply(db)` does the writing inside a transaction; `ids` are what changed (so the page reloads).
async function twoStep({ args, ctx = {}, summary, ask, apply, ids, undo }) {
  if (args.confirmed !== true) {
    return {
      needs_confirmation: true,
      summary,
      next_step: `Nothing is changed yet. The app shows the person this summary with the buttons, so do not repeat it: ask only "${ask}". Only after they say yes, call this tool again with exactly the same arguments and confirmed true.`,
    };
  }
  if (!ctx.userConfirms) throw new HttpError(400, 'The person has not said yes to the summary yet, so nothing was changed. Show them the summary and ask them to confirm.');
  if (ctx.booked?.length) throw new HttpError(400, 'Something was already changed in this answer. Ask the person before doing another change.');
  if (ctx.db) await apply(ctx.db);
  else await sql.begin(apply);
  ctx.booked?.push(...(ids?.length ? ids : [0]));
  return { done: true, summary, how_to_undo: undo, next_step: 'Tell the person it is done, in one short sentence, and that it can be undone if they change their mind. Do not change anything else unless they ask.' };
}

const positive = (value, what) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `Which ${what}? Look it up first.`);
  return n;
};

const text = (value) => (value === undefined || value === null ? undefined : String(value).trim());

// A colour as the person says it ("Sky", "#3b82f6"); an empty string means no colour of its own.
const COLOURS = `one of ${COLOR_KEYS.join(', ')}, or a hex colour such as #3b82f6; an empty string takes the colour off`;
function colourOf(value) {
  const typed = String(value ?? '').trim().toLowerCase();
  try {
    return parseColor(typed);
  } catch {
    throw new HttpError(400, `"${value}" is not a colour here. Use ${COLOURS}.`);
  }
}

// The bookings a tool acts on: one booking, every live one of its group, or several named by id.
async function targetsOf(args) {
  const several = Array.isArray(args.booking_ids) && args.booking_ids.length ? [...new Set(args.booking_ids.map((v) => positive(v, 'booking')))] : null;
  if (several?.length > 60) throw new HttpError(400, 'At most 60 bookings at once.');
  const id = several ? several[0] : positive(args.booking_id, 'booking');
  const [one] = await sql`SELECT id, group_id, deleted_at FROM bookings WHERE id = ${id}`;
  if (!one) throw new HttpError(404, `There is no booking ${id}.`);
  if (one.deleted_at) throw new HttpError(409, `Booking ${id} is deleted. Bring it back with restore_booking first.`);
  const rows = await sql`
    SELECT b.id, b.status, b.guest_id, b.adults, b.children, b.notes, b.channel, b.rate_plan, b.label, b.organization, b.color, b.room_id,
           to_char(b.check_in_time, 'HH24:MI') AS check_in_time, to_char(b.check_out_time, 'HH24:MI') AS check_out_time,
           r.number AS room, COALESCE(g.name, NULLIF(b.label, ''), NULLIF(b.organization, ''), 'On hold') AS who,
           lower(b.stay)::text AS check_in, upper(b.stay)::text AS check_out
    FROM bookings b JOIN rooms r ON r.id = b.room_id LEFT JOIN guests g ON g.id = b.guest_id
    WHERE b.deleted_at IS NULL AND ${several ? sql`b.id = ANY(${several}::int[])` : args.whole_group && one.group_id ? sql`b.group_id = ${one.group_id}` : sql`b.id = ${id}`}
    ORDER BY lower(b.stay), r.number`;
  const lost = several?.filter((n) => !rows.some((r) => r.id === n)) ?? [];
  if (lost.length) throw new HttpError(404, `These bookings are deleted or do not exist: ${lost.join(', ')}. Leave them out, or bring them back first.`);
  return rows;
}

const bookingProps = {
  booking_id: { type: 'INTEGER', description: 'The booking, by the id list_bookings returns (any one booking of a group will do)' },
  whole_group: { type: 'BOOLEAN', description: 'true: every booking in the same group (rooms booked together)' },
  booking_ids: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'Several bookings at once, instead of booking_id (at most 60)' },
};
const confirmedProp = { confirmed: { type: 'BOOLEAN', description: 'true ONLY after the person said yes to the summary' } };
const TWO_STEPS = 'It is TWO STEPS: call it WITHOUT confirmed first and ask for a yes (the app shows the summary); only after they say yes call it again with exactly the same arguments and confirmed true.';

async function guestRow(id, { deleted = false } = {}) {
  const [g] = await sql`
    SELECT id, name, phone, email, notes, organization, color, deleted_at, deleted_by,
           (SELECT count(*)::int FROM bookings b WHERE b.guest_id = guests.id AND b.deleted_at IS NULL) AS live_stays,
           (SELECT count(*)::int FROM bookings b WHERE b.guest_id = guests.id) AS all_stays
    FROM guests WHERE id = ${id} AND ${deleted ? sql`deleted_at IS NOT NULL` : sql`deleted_at IS NULL`}`;
  return g;
}

const COLOUR_OF = { confirmed: 'Confirmed', on_hold: 'On hold', checkIn: 'Check-in', checkOut: 'Check-out' };

export const ACTION_TOOLS = [
  {
    name: 'add_guest',
    description: `Add a guest to the guest book without a booking. ${TWO_STEPS} Undo: delete_guest.`,
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Full name' },
        phone: { type: 'STRING' }, email: { type: 'STRING' }, organization: { type: 'STRING' }, notes: { type: 'STRING' },
        color: { type: 'STRING', description: `The colour of this guest's bookings: ${COLOURS}` },
        ...confirmedProp,
      },
      required: ['name'],
    },
    async run(args, ctx) {
      const name = text(args.name);
      if (!name) throw new HttpError(400, "What is the guest's name?");
      const same = await sql`SELECT id, phone, organization FROM guests WHERE deleted_at IS NULL AND lower(name) = lower(${name})`;
      const summary = { new_guest: name, phone: text(args.phone) || null, email: text(args.email) || null, organization: text(args.organization) || null, notes: text(args.notes) || null, colour: args.color === undefined ? null : colourOf(args.color), already_called_this: same.length };
      let newId = null;
      const result = await twoStep({
        args, ctx, summary, ask: 'Shall I add them?', ids: [],
        undo: 'delete_guest on the new guest',
        apply: async (db) => {
          [{ id: newId }] = await db`INSERT INTO guests (name, phone, email, organization, notes, color) VALUES (${name}, ${summary.phone}, ${summary.email}, ${summary.organization}, ${summary.notes}, ${summary.colour}) RETURNING id`;
        },
      });
      return newId ? { ...result, guest_id: newId } : result;
    },
  },
  {
    name: 'edit_guest',
    description: `Change a guest's name, phone, email, organization, notes or colour (an empty string clears a field). Find the guest_id with list_guests or find_contact. ${TWO_STEPS} The result lists the old values (was) so the change can be set back.`,
    parameters: {
      type: 'OBJECT',
      properties: {
        guest_id: { type: 'INTEGER' },
        name: { type: 'STRING' }, phone: { type: 'STRING' }, email: { type: 'STRING' }, organization: { type: 'STRING' }, notes: { type: 'STRING' },
        color: { type: 'STRING', description: `The colour of this guest's bookings: ${COLOURS}` },
        ...confirmedProp,
      },
      required: ['guest_id'],
    },
    async run(args, ctx) {
      const g = await guestRow(positive(args.guest_id, 'guest'));
      if (!g) throw new HttpError(404, 'That guest was not found, or is deleted (use restore_guest first).');
      const change = {};
      for (const key of ['name', 'phone', 'email', 'organization', 'notes']) {
        const v = text(args[key]);
        if (v !== undefined) change[key] = key === 'name' ? v : v || null;
      }
      if (args.color !== undefined) change.color = colourOf(args.color);
      if ('name' in change && !change.name) throw new HttpError(400, 'A guest needs a name.');
      if (!Object.keys(change).length) throw new HttpError(400, 'What should change? Ask for the new name, phone, email, organization, notes or colour.');
      const summary = { guest: g.name, changes: Object.fromEntries(Object.entries(change).map(([k, v]) => [k, { was: g[k] ?? null, now: v }])) };
      return twoStep({
        args, ctx, summary, ask: 'Shall I make the change?', ids: [g.id],
        undo: 'edit_guest again with the old values listed under was',
        apply: (db) => db`UPDATE guests SET ${db(change, ...Object.keys(change))} WHERE id = ${g.id} AND deleted_at IS NULL`,
      });
    },
  },
  {
    name: 'delete_guest',
    description: `Delete a guest from the guest book. The guest is only MARKED deleted (they can be brought back with restore_guest). A guest with stays still on the calendar cannot be deleted: delete those bookings first, or merge the guest into another. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { guest_id: { type: 'INTEGER' }, ...confirmedProp }, required: ['guest_id'] },
    async run(args, ctx) {
      const g = await guestRow(positive(args.guest_id, 'guest'));
      if (!g) throw new HttpError(404, 'That guest was not found, or is already deleted.');
      if (g.live_stays > 0) throw new HttpError(409, `${g.name} has ${g.live_stays} ${g.live_stays === 1 ? 'stay' : 'stays'} on the calendar. Delete those bookings first, or merge this guest into another.`);
      return twoStep({
        args, ctx, ids: [g.id], summary: { delete_guest: g.name, past_stays_kept: g.all_stays }, ask: 'Shall I delete them?',
        undo: 'restore_guest',
        apply: (db) => db`UPDATE guests SET deleted_at = now(), deleted_by = ${ctx.by ?? 'assistant'} WHERE id = ${g.id} AND deleted_at IS NULL`,
      });
    },
  },
  {
    name: 'restore_guest',
    description: `Bring back a guest who was deleted (their old stays were never touched). Find them with list_guests and include_deleted true. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { guest_id: { type: 'INTEGER' }, ...confirmedProp }, required: ['guest_id'] },
    async run(args, ctx) {
      const g = await guestRow(positive(args.guest_id, 'guest'), { deleted: true });
      if (!g) throw new HttpError(404, 'That guest is not deleted, or was not found.');
      return twoStep({
        args, ctx, ids: [g.id], summary: { bring_back: g.name, deleted_by: g.deleted_by, stays: g.all_stays }, ask: 'Shall I bring them back?',
        undo: 'delete_guest',
        apply: (db) => db`UPDATE guests SET deleted_at = NULL, deleted_by = NULL WHERE id = ${g.id} AND deleted_at IS NOT NULL`,
      });
    },
  },
  {
    name: 'merge_guests',
    description: `Merge two guest records that are the same person: every stay of merge_id moves to keep_id, keep_id keeps its own name and details and takes any phone, email, organization or colour it lacks from the other, and the notes of both are kept. Unlike a merge in the app, the merged guest is NOT removed: it is only marked deleted with a note saying who it was, so undo_guest_merge can put everything back exactly. Find both ids with find_contact or list_guests. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { keep_id: { type: 'INTEGER', description: 'The guest who stays' }, merge_id: { type: 'INTEGER', description: 'The duplicate that goes into keep_id' }, ...confirmedProp }, required: ['keep_id', 'merge_id'] },
    async run(args, ctx) {
      const keepId = positive(args.keep_id, 'guest to keep');
      const goneId = positive(args.merge_id, 'guest to merge');
      if (keepId === goneId) throw new HttpError(400, 'Choose two different guests.');
      const keep = await guestRow(keepId);
      const gone = await guestRow(goneId);
      if (!keep || !gone) throw new HttpError(404, 'One of the guests was not found, or is deleted.');
      const fills = ['phone', 'email', 'organization', 'color'].filter((k) => !keep[k] && gone[k]);
      const summary = {
        keep: `${keep.name} (#${keep.id})`, merge_into_it: `${gone.name} (#${gone.id})`,
        stays_that_move: gone.all_stays, details_filled_in: fills,
        note: 'The merged guest is only marked deleted, so the merge can be undone.',
      };
      const today = new Date().toISOString().slice(0, 10);
      const by = ctx.by ?? 'assistant';
      return twoStep({
        args, ctx, summary, ask: 'Shall I merge them?', ids: [keep.id, gone.id],
        undo: `undo_guest_merge with merged_id ${gone.id}`,
        apply: async (db) => {
          const old = ['phone', 'email', 'organization'].filter((k) => gone[k]).map((k) => `${k} ${gone[k]}`).join(', ');
          const line = `Merged "${gone.name}" into this guest on ${today} by ${by}${old ? `. Their details were: ${old}` : ''}.`;
          const notes = [keep.notes, gone.notes && `Notes from "${gone.name}": ${gone.notes}`, line].filter(Boolean).join('\n\n');
          await db`UPDATE bookings SET guest_id = ${keep.id}, updated_by = ${by} WHERE guest_id = ${gone.id}`;
          await db`UPDATE guests SET phone = ${keep.phone || gone.phone || null}, email = ${keep.email || gone.email || null},
                   organization = ${keep.organization || gone.organization || null}, color = ${keep.color || gone.color || null}, notes = ${notes}
                   WHERE id = ${keep.id}`;
          // What undo needs: who the survivor is and what it had before (the marker is the last line of the merged guest's notes).
          const marker = `[merged into guest #${keep.id}; before: ${JSON.stringify({ phone: keep.phone, email: keep.email, organization: keep.organization, color: keep.color })}]`;
          await db`UPDATE guests SET deleted_at = now(), deleted_by = ${by}, notes = ${[gone.notes, marker].filter(Boolean).join('\n\n')} WHERE id = ${gone.id}`;
        },
      });
    },
  },
  {
    name: 'undo_guest_merge',
    description: `Undo a merge made with merge_guests: the merged (deleted) guest comes back, their stays move back to them, and the survivor's notes and filled-in details are put back as they were. merged_id is the guest who was merged away (find them with list_guests, include_deleted true). Only works for merges made by the assistant. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { merged_id: { type: 'INTEGER', description: 'The guest who was merged away (now deleted)' }, ...confirmedProp }, required: ['merged_id'] },
    async run(args, ctx) {
      const goneId = positive(args.merged_id, 'merged guest');
      const gone = await guestRow(goneId, { deleted: true });
      const mark = /\[merged into guest #(\d+); before: (\{.*\})\]\s*$/.exec(gone?.notes ?? '');
      if (!gone || !mark) throw new HttpError(404, 'That guest was not merged by the assistant, so this tool cannot undo it. They may still be restorable with restore_guest.');
      const keepId = Number(mark[1]);
      const before = JSON.parse(mark[2]);
      const keep = await guestRow(keepId);
      if (!keep) throw new HttpError(409, 'The guest they were merged into has since been deleted. Restore that guest first.');
      const moved = await sql`
        SELECT DISTINCT booking_id FROM booking_history
        WHERE action = 'update' AND changed_at = ${gone.deleted_at} AND (old_row->>'guest_id')::int = ${goneId} AND (new_row->>'guest_id')::int = ${keepId}`;
      const ids = moved.map((m) => m.booking_id);
      const summary = { bring_back: `${gone.name} (#${gone.id})`, stays_that_move_back: ids.length, from: `${keep.name} (#${keep.id})` };
      const by = ctx.by ?? 'assistant';
      return twoStep({
        args, ctx, summary, ask: 'Shall I undo the merge?', ids: [keep.id, gone.id],
        undo: 'merge_guests again',
        apply: async (db) => {
          if (ids.length) await db`UPDATE bookings SET guest_id = ${goneId}, updated_by = ${by} WHERE id = ANY(${ids}::int[]) AND guest_id = ${keepId}`;
          const notes = (keep.notes ?? '')
            .split('\n\n')
            .filter((p) => !(p.startsWith(`Merged "${gone.name}" into this guest on`) || p.startsWith(`Notes from "${gone.name}":`)))
            .join('\n\n') || null;
          const back = (k) => (keep[k] && keep[k] === gone[k] ? before[k] ?? null : keep[k]);
          await db`UPDATE guests SET phone = ${back('phone')}, email = ${back('email')}, organization = ${back('organization')}, color = ${back('color')}, notes = ${notes} WHERE id = ${keepId}`;
          const goneNotes = gone.notes.replace(/\n*\[merged into guest #\d+; before: \{.*\}\]\s*$/, '') || null;
          await db`UPDATE guests SET deleted_at = NULL, deleted_by = NULL, notes = ${goneNotes} WHERE id = ${goneId}`;
        },
      });
    },
  },
  {
    name: 'delete_booking',
    description: `Delete a booking (or, with whole_group, every room booked together). It is only MARKED deleted: restore_booking brings it back, with who deleted it and when. Use it to release a hold as well. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { ...bookingProps, ...confirmedProp } },
    async run(args, ctx) {
      const targets = await targetsOf(args);
      const ids = targets.map((t) => t.id);
      return twoStep({
        args, ctx, ids,
        summary: { delete: targets.map((t) => ({ booking_id: t.id, guest: t.who, room: t.room, stay: `${t.check_in} to ${t.check_out}`, status: t.status })) },
        ask: 'Shall I delete it?', undo: 'restore_booking',
        apply: (db) => db`UPDATE bookings SET deleted_at = now(), deleted_by = ${ctx.by ?? 'assistant'} WHERE id = ANY(${ids}::int[]) AND deleted_at IS NULL`,
      });
    },
  },
  {
    name: 'set_booking_status',
    description: `Change the status of a booking (or of every room booked together with whole_group): confirmed, on_hold, checked_in, checked_out or cancelled. on_hold turns a booking back into a hold. A hold becomes a real booking by setting confirmed (it must have a guest); to release a hold use delete_booking. Cancelling frees the room but keeps the booking on file; setting confirmed again re-opens it if the room is still free. ${TWO_STEPS} Undo: set the old status back.`,
    parameters: { type: 'OBJECT', properties: { ...bookingProps, status: { type: 'STRING', description: 'confirmed, on_hold, checked_in, checked_out or cancelled' }, ...confirmedProp }, required: ['status'] },
    async run(args, ctx) {
      if (!STATUSES.includes(args.status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`);
      const targets = await targetsOf(args);
      if (args.status !== 'on_hold' && targets.some((t) => t.status === 'on_hold' && !t.guest_id)) {
        throw new HttpError(400, 'A hold with no guest cannot take this status. To release it, use delete_booking. To confirm it, ask who the guest is (edit it with update_booking and a guest_id, or find or add the guest first).');
      }
      const ids = targets.map((t) => t.id);
      const by = ctx.by ?? 'assistant';
      return twoStep({
        args, ctx, ids,
        summary: { change_status: targets.map((t) => ({ booking_id: t.id, guest: t.who, room: t.room, stay: `${t.check_in} to ${t.check_out}`, was: t.status, now: args.status })) },
        ask: 'Shall I make the change?', undo: 'set_booking_status with the old status listed under was',
        apply: async (db) => {
          try {
            await db`UPDATE bookings SET status = ${args.status}, updated_by = ${by} WHERE id = ANY(${ids}::int[])`;
          } catch (err) {
            if (/exclu|overlap|conflict/i.test(err.message)) throw new HttpError(409, 'That room has been booked for those days since, so this booking cannot be re-opened as it was.');
            throw err;
          }
        },
      });
    },
  },
  {
    name: 'update_booking',
    description: `Change the details of a booking (or of every room booked together with whole_group): adults, children, notes, channel (Direct, Phone, Email, Website, Walk-in, Agent), rate_plan (EP, CP, MAP, AP), label, organization, check_in_time, check_out_time (HH:MM), color, or the guest (guest_id, from list_guests or find_contact). To change dates or rooms use change_booking. An empty string clears a text field. ${TWO_STEPS} The result lists the old values (was) so it can be set back, and booking_history keeps every change.`,
    parameters: {
      type: 'OBJECT',
      properties: {
        ...bookingProps,
        adults: { type: 'INTEGER', description: 'Adults in THIS booking row (each room has its own)' },
        children: { type: 'INTEGER' },
        notes: { type: 'STRING', description: 'REPLACES the whole note. To add something to a note use add_note' },
        add_note: { type: 'STRING', description: 'Words to add under the note that is there; nothing already written is lost' }, channel: { type: 'STRING' }, rate_plan: { type: 'STRING' }, label: { type: 'STRING' }, organization: { type: 'STRING' },
        check_in_time: { type: 'STRING', description: 'HH:MM, or empty for not set' }, check_out_time: { type: 'STRING', description: 'HH:MM, or empty for not set' },
        guest_id: { type: 'INTEGER', description: 'Give the booking to this guest' },
        color: { type: 'STRING', description: `The booking's own colour on the calendar: ${COLOURS} (it then follows the guest or the status)` },
        ...confirmedProp,
      },
    },
    async run(args, ctx) {
      const targets = await targetsOf(args);
      const change = {};
      if (args.adults !== undefined) {
        if (!Number.isInteger(args.adults) || args.adults < 1) throw new HttpError(400, 'A room has at least one adult.');
        change.adults = args.adults;
      }
      if (args.children !== undefined) {
        if (!Number.isInteger(args.children) || args.children < 0) throw new HttpError(400, 'Children cannot be negative.');
        change.children = args.children;
      }
      for (const key of ['notes', 'label', 'organization']) if (text(args[key]) !== undefined) change[key] = text(args[key]) || null;
      const added = text(args.add_note);
      if (added && change.notes !== undefined) throw new HttpError(400, 'Use either notes (replace) or add_note (add), not both.');
      const noteWith = (was) => [was?.trim(), added].filter(Boolean).join('\n');
      if (text(args.channel)) change.channel = text(args.channel);
      if (text(args.rate_plan)) change.rate_plan = text(args.rate_plan).toUpperCase();
      for (const key of ['check_in_time', 'check_out_time']) if (args[key] !== undefined) change[key] = parseTime(text(args[key]) || null, key);
      if (args.color !== undefined) change.color = colourOf(args.color);
      let guestName = null;
      if (args.guest_id !== undefined) {
        const g = await guestRow(positive(args.guest_id, 'guest'));
        if (!g) throw new HttpError(404, 'That guest was not found, or is deleted.');
        change.guest_id = g.id;
        guestName = g.name;
      }
      if (!Object.keys(change).length && !added) throw new HttpError(400, 'What should change? Ask which detail.');
      const ids = targets.map((t) => t.id);
      const by = ctx.by ?? 'assistant';
      const sameNote = targets.every((t) => t.notes === targets[0].notes);
      const told = added ? { ...change, notes: sameNote ? noteWith(targets[0].notes) : `${added} (added under each)` } : change;
      return twoStep({
        args, ctx, ids,
        summary: {
          bookings: targets.map((t) => ({ booking_id: t.id, guest: t.who, room: t.room, stay: `${t.check_in} to ${t.check_out}`, ...(added && !sameNote ? { note_was: t.notes ?? null } : {}) })),
          changes: Object.fromEntries(Object.entries(told).map(([k, v]) => [k, { was: targets.every((t) => t[k] === targets[0][k]) ? targets[0][k] ?? null : 'different in each room', now: k === 'guest_id' ? guestName : v }])),
        },
        ask: 'Shall I make the change?', undo: 'update_booking again with the old values listed under was',
        apply: async (db) => {
          if (!added) return db`UPDATE bookings SET ${db({ ...change, updated_by: by }, ...Object.keys(change), 'updated_by')} WHERE id = ANY(${ids}::int[])`;
          for (const t of targets) await db`UPDATE bookings SET ${db({ ...change, notes: noteWith(t.notes), updated_by: by }, ...Object.keys(change), 'notes', 'updated_by')} WHERE id = ${t.id}`;
        },
      });
    },
  },
  {
    name: 'set_room_active',
    description: `Retire a room (active false: it no longer shows for new bookings, and its old bookings are kept) or bring a retired room back (active true). ${TWO_STEPS} Undo: set the opposite.`,
    parameters: { type: 'OBJECT', properties: { room: { type: 'STRING', description: 'Room number, for example 204' }, active: { type: 'BOOLEAN' }, ...confirmedProp }, required: ['room', 'active'] },
    async run(args, ctx) {
      const number = text(args.room);
      const [room] = await sql`SELECT id, number, active FROM rooms WHERE number = ${number}`;
      if (!room) throw new HttpError(404, `There is no room ${number}.`);
      if (typeof args.active !== 'boolean') throw new HttpError(400, 'Retire it (active false) or bring it back (active true)?');
      if (room.active === args.active) throw new HttpError(409, `Room ${room.number} is already ${room.active ? 'in use' : 'retired'}.`);
      const [{ ahead }] = await sql`SELECT count(*)::int AS ahead FROM bookings b WHERE b.room_id = ${room.id} AND ${LIVE} AND upper(b.stay) > current_date`;
      return twoStep({
        args, ctx, ids: [room.id], ask: args.active ? 'Shall I bring it back?' : 'Shall I retire it?',
        summary: { room: room.number, now: args.active ? 'back in use' : 'retired', upcoming_or_current_bookings_in_it: ahead, note: args.active ? null : 'Its bookings stay on file; the room just stops being offered.' },
        undo: `set_room_active ${room.number} ${!args.active}`,
        apply: (db) => db`UPDATE rooms SET active = ${args.active} WHERE id = ${room.id}`,
      });
    },
  },
  {
    name: 'edit_room',
    description: `Change a room's number or its own colour (bookings without a colour of their own use it). ${TWO_STEPS} The result lists the old values (was).`,
    parameters: {
      type: 'OBJECT',
      properties: { room: { type: 'STRING', description: 'Room number now, for example 204' }, new_number: { type: 'STRING' }, color: { type: 'STRING', description: COLOURS }, ...confirmedProp },
      required: ['room'],
    },
    async run(args, ctx) {
      const [room] = await sql`SELECT id, number, color FROM rooms WHERE number = ${text(args.room)}`;
      if (!room) throw new HttpError(404, `There is no room ${args.room}.`);
      const change = {};
      if (text(args.new_number)) change.number = text(args.new_number);
      if (args.color !== undefined) change.color = colourOf(args.color);
      if (!Object.keys(change).length) throw new HttpError(400, 'What should change, the number or the colour?');
      if (change.number && change.number !== room.number) {
        const [same] = await sql`SELECT id FROM rooms WHERE number = ${change.number}`;
        if (same) throw new HttpError(409, `There is already a room ${change.number}.`);
      }
      return twoStep({
        args, ctx, ids: [room.id], ask: 'Shall I change it?', undo: 'edit_room again with the old values listed under was',
        summary: { room: room.number, changes: Object.fromEntries(Object.entries(change).map(([k, v]) => [k, { was: room[k] ?? null, now: v }])) },
        apply: (db) => db`UPDATE rooms SET ${db(change, ...Object.keys(change))} WHERE id = ${room.id}`,
      });
    },
  },
  {
    name: 'set_company_color',
    description: `Set a company's colour, which its guests' bookings take on the calendar (a guest's own colour is left alone). Find the company with list_companies. ${TWO_STEPS}`,
    parameters: { type: 'OBJECT', properties: { company: { type: 'STRING' }, color: { type: 'STRING', description: COLOURS }, ...confirmedProp }, required: ['company', 'color'] },
    async run(args, ctx) {
      const wanted = String(args.company ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
      const company = (await listCompanies(wanted)).find((c) => c.name.toLowerCase() === wanted);
      if (!company) throw new HttpError(404, `There is no company called ${args.company}. Look it up with list_companies.`);
      const color = colourOf(args.color);
      return twoStep({
        args, ctx, ids: [], ask: 'Shall I change it?', undo: 'set_company_color with the old colour listed under was',
        summary: { company: company.name, guests: company.guests, changes: { colour: { was: await companyColor(company.name), now: color } } },
        apply: (db) => setCompanyColor(company.name, color, db),
      });
    },
  },
  {
    name: 'change_saved_view',
    description: `Save, rename or delete a saved view of the Bookings or Guests list (a named set of filters everybody sees). action: save, rename or delete. See the ones there are with list_saved_views. ${TWO_STEPS} A deleted view comes back by saving it again with the filters listed under was.`,
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'save, rename or delete' },
        page: { type: 'STRING', description: 'bookings or guests' },
        name: { type: 'STRING', description: 'The name of the view' },
        new_name: { type: 'STRING', description: 'For rename' },
        filters: {
          type: 'ARRAY',
          description: 'For save. bookings keys: tab (upcoming, current, week, month, hold, past, deleted, all), status, floor, org, df and dt (from and to, YYYY-MM-DD), nmin and nmax (nights), q (search). guests keys: sort (name, stays, recent), dir (asc, desc), floor, org, from, to, contact (phone, email, both, any, none), smin and smax (stays), q',
          items: { type: 'OBJECT', properties: { key: { type: 'STRING' }, value: { type: 'STRING' } }, required: ['key', 'value'] },
        },
        ...confirmedProp,
      },
      required: ['action', 'page', 'name'],
    },
    async run(args, ctx) {
      const all = await loadViews();
      const params = Object.fromEntries((Array.isArray(args.filters) ? args.filters : []).map((f) => [String(f?.key), String(f?.value ?? '')]));
      const view = cleanView({ page: args.page, name: args.name, params });
      const same = all.find((v) => v.page === view.page && v.name.toLowerCase() === view.name.toLowerCase());
      const filters = (v) => Object.entries(v.params ?? {}).map(([k, value]) => `${k}: ${value}`).join(', ') || 'no filters';
      let next;
      let summary;
      if (args.action === 'save') {
        if (!Object.keys(view.params).length) throw new HttpError(400, 'Which filters should the view keep?');
        next = same ? all.map((v) => (v.id === same.id ? { ...v, ...view } : v)) : [...all, { id: randomUUID(), ...view }];
        if (next.length > MAX_VIEWS) throw new HttpError(400, `You can keep up to ${MAX_VIEWS} views. Delete one first.`);
        summary = { save_view: view.name, page: view.page, changes: { filters: { was: same ? filters(same) : null, now: filters(view) } } };
      } else if (args.action === 'rename' || args.action === 'delete') {
        if (!same) throw new HttpError(404, `There is no saved view called ${view.name} on ${view.page}.`);
        const label = String(args.new_name ?? '').trim().slice(0, 40);
        if (args.action === 'rename' && !label) throw new HttpError(400, 'What should it be called?');
        next = args.action === 'delete' ? all.filter((v) => v.id !== same.id) : all.map((v) => (v.id === same.id ? { ...v, name: label } : v));
        summary = args.action === 'delete'
          ? { delete_view: same.name, page: view.page, was: filters(same) }
          : { page: view.page, changes: { name: { was: same.name, now: label } } };
      } else throw new HttpError(400, 'action must be save, rename or delete');
      return twoStep({
        args, ctx, ids: [], summary, ask: 'Shall I do it?', undo: 'change_saved_view the other way round, with the old name or filters listed under was',
        apply: (db) => saveViews(next, db),
      });
    },
  },
  {
    name: 'update_settings',
    description: `Change the app's settings: check_in_time and check_out_time (HH:MM, the defaults for new bookings), auto_checkout (true or false: a stay becomes Checked out by itself once its day and time have passed), default_view (timeline, month, calendar or day), default_span (auto, 7, 14, 30 or month), and the colours: a floor's (floor with floor_color), Confirmed and On hold bookings', and the check-in and check-out days'. Read the current ones with property_settings. ${TWO_STEPS} The result lists the old values (was) so it can be set back.`,
    parameters: {
      type: 'OBJECT',
      properties: {
        check_in_time: { type: 'STRING' }, check_out_time: { type: 'STRING' }, auto_checkout: { type: 'BOOLEAN' },
        default_view: { type: 'STRING' }, default_span: { type: 'STRING' },
        floor: { type: 'STRING', description: 'Floor digit, 1 to 9, for floor_color' },
        floor_color: { type: 'STRING', description: `${COLOURS} (back to the default)` },
        confirmed_color: { type: 'STRING' }, on_hold_color: { type: 'STRING' }, check_in_color: { type: 'STRING' }, check_out_color: { type: 'STRING' },
        ...confirmedProp,
      },
    },
    async run(args, ctx) {
      const change = {};
      if (args.check_in_time !== undefined) change.checkInTime = parseTime(text(args.check_in_time) || null, 'check_in_time');
      if (args.check_out_time !== undefined) change.checkOutTime = parseTime(text(args.check_out_time) || null, 'check_out_time');
      if (args.auto_checkout !== undefined) {
        if (typeof args.auto_checkout !== 'boolean') throw new HttpError(400, 'auto_checkout is true or false');
        change.autoCheckout = args.auto_checkout;
      }
      if (args.default_view !== undefined) {
        if (!VIEW_CHOICES.includes(args.default_view)) throw new HttpError(400, `default_view must be one of ${VIEW_CHOICES.join(', ')}`);
        change.defaultView = args.default_view;
      }
      if (args.default_span !== undefined) {
        if (!SPAN_CHOICES.includes(String(args.default_span))) throw new HttpError(400, `default_span must be one of ${SPAN_CHOICES.join(', ')}`);
        change.defaultSpan = String(args.default_span);
      }
      if (args.floor_color !== undefined) {
        if (!/^[1-9]$/.test(text(args.floor) ?? '')) throw new HttpError(400, 'Which floor? Give its digit, 1 to 9.');
        change.floorColors = { [text(args.floor)]: colourOf(args.floor_color) };
      }
      if (args.confirmed_color !== undefined) change.statusColors = { confirmed: colourOf(args.confirmed_color) };
      if (args.on_hold_color !== undefined) change.statusColors = { ...change.statusColors, on_hold: colourOf(args.on_hold_color) };
      if (args.check_in_color !== undefined) change.stayColors = { checkIn: colourOf(args.check_in_color) };
      if (args.check_out_color !== undefined) change.stayColors = { ...change.stayColors, checkOut: colourOf(args.check_out_color) };
      if (!Object.keys(change).length) throw new HttpError(400, 'Which setting should change?');
      const [row] = await sql`SELECT value FROM settings WHERE key = 'app'`;
      const current = mergeSettings(row?.value);
      const next = patchSettings(current, change);
      return twoStep({
        args, ctx, ids: [], ask: 'Shall I change it?', undo: 'update_settings again with the old values listed under was',
        summary: {
          changes: Object.fromEntries(Object.entries(change).flatMap(([k, v]) => (
            v && typeof v === 'object'
              ? Object.keys(v).map((which) => [k === 'floorColors' ? `floor ${which} colour` : `${COLOUR_OF[which]} colour`, { was: current[k][which] ?? null, now: next[k][which] ?? null }])
              : [[k, { was: current[k] ?? null, now: next[k] }]]
          ))),
        },
        apply: (db) => db`INSERT INTO settings (key, value) VALUES ('app', ${db.json(next)}) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      });
    },
  },
];

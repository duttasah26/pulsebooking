import { TOOLS, todayIST } from './assistantTools';
import { takePart } from './assistantParts';
import { addDays } from './dates';

/*
  Questions so plain that no model is needed: the whole message must match, then the lookup runs and the part is drawn at once (faster, and it
  uses none of the free plan's few calls a minute). Anything else, and anything that asks for a change, goes to the model.
  Each: [pattern, (match) => ({ name, args, tag?, say(result, rows), otherwise? })]. rows: how many the part shows. A say of null: not answered, so otherwise is tried, then the model.
*/
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dayOf = (word) => (word?.trim() === 'tomorrow' ? { day: addDays(todayIST(), 1), word: 'tomorrow' } : { day: todayIST(), word: 'today' });
const monthOf = (word) => (word === 'next' ? { month: 'next', word: 'next month' } : { month: 'this', word: 'this month' });

// Notes. READ: the many ways to ask for them, before the word itself.
const READ = '(?:(?:can|could|will) you )?(?:(?:show|read|give|tell|check|see|open|find)(?: me| out)? |(?:what|which) (?:are|is) |whats |are there |do we have |is there )?(?:any |all |my )?(?:the |a )?';
const noted = (n) => plural(n, 'booking has a note', 'bookings have a note');
const ALL_NOTES = { name: 'list_bookings', args: { with_notes: true, limit: 100 }, say: (r, rows) => (rows ? `${noted(rows)}, from today on.` : 'No current or coming booking has a note.') };
const NOT_A_NAME = /^(?:all|every\w*|any\w*|guests?|bookings?|holds?|this|next|last|the|my|past|old|today|tomorrow|yesterday)\b|\b(?:week|month|weekend|add|write|delete|remove|change|save|edit)\b/;
function notesOf(who) {
  if (NOT_A_NAME.test(who)) return null;
  if (/^\d{3}$/.test(who)) return { name: 'list_bookings', args: { room: who, with_notes: true }, say: (r, rows) => (rows ? `${noted(rows)} in room ${who}, from today on.` : `No current or coming booking in room ${who} has a note.`) };
  return { name: 'list_bookings', args: { name: who, any_date: true, with_notes: true, newest_first: true }, say: (r, rows) => (rows ? `${noted(rows)} for ${r.bookings[0].who}.` : null) };
}

const ASKED = [
  [/^who(?: is|s| are)? (?:arriving|coming|checking in)( today| tomorrow)?$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'arrivals_and_departures', args: { from: day }, tag: '[[list: arriving]]', say: (r, rows) => (rows ? `${plural(rows, 'booking arrives', 'bookings arrive')} ${word}.` : `Nobody arrives ${word}.`) };
  }],
  [/^who(?: is|s| are)? (?:leaving|checking out)( today| tomorrow)?$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'arrivals_and_departures', args: { from: day }, tag: '[[list: leaving]]', say: (r, rows) => (rows ? `${plural(rows, 'booking leaves', 'bookings leave')} ${word}.` : `Nobody leaves ${word}.`) };
  }],
  // Notes of one day; with none that day, the next ones, so the answer is never a dead end.
  [new RegExp(`^${READ}(?:(todays|tomorrows) )?notes(?: (?:for|from|of))?( today| tomorrow)?$`), ([, whose, w]) => {
    const { day, word } = dayOf(whose === 'tomorrows' ? 'tomorrow' : w);
    if (!whose && !w) return ALL_NOTES;
    return { name: 'list_bookings', args: { from: day, to: day, with_notes: true }, say: (r, rows) => (rows ? `${noted(rows)} ${word}.` : null), otherwise: { ...ALL_NOTES, say: (r, rows) => (rows ? `No notes ${word}. These are the next ones.` : 'No current or coming booking has a note.') } };
  }],
  // "notes for 102", "what are the notes on Sharma", "read Sharma's notes". A name nobody has goes to the model.
  [new RegExp(`^${READ}notes? (?:for|of|on|about|in|from) (?:the )?(?:room |booking |guest )?(.+)$`), ([, who]) => notesOf(who)],
  [new RegExp(`^${READ}(?:room )?(.+?)s? notes?$`), ([, who]) => notesOf(who)],
  [/^(?:which|what) rooms are free( today| tonight| tomorrow)$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'check_availability', args: { check_in: day, check_out: addDays(day, 1) }, say: (r) => (r.free_count ? `${plural(r.free_count, 'room is', 'rooms are')} free ${word}.` : `No room is free ${word}.`) };
  }],
  [/^how many nights are booked (this|next) month$/, ([, w]) => {
    const { month, word } = monthOf(w);
    return { name: 'month_summary', args: { month }, say: (r) => `${plural(r.booked_room_nights, 'night is', 'nights are')} booked ${word}.` };
  }],
  [/^(?:which|what) days are (?:quiet|free|empty) (this|next) month$/, ([, w]) => {
    const { month } = monthOf(w);
    const first = `${todayIST().slice(0, 7)}-01`;
    const start = month === 'next' ? `${addDays(first, 32).slice(0, 7)}-01` : first;
    const end = addDays(`${addDays(start, 32).slice(0, 7)}-01`, -1);
    return { name: 'free_rooms_by_day', args: { from: month === 'next' ? start : todayIST(), to: end }, say: (r) => `About ${plural(Math.round(r.average_free_rooms), 'room is', 'rooms are')} free on an average day, out of ${r.total_rooms}.` };
  }],
];

const plainly = (text) => text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(please|hey|hi)\b/g, ' ').replace(/\s+/g, ' ').trim();

// { reply, part } or null when the question is not one of these.
export async function quickAnswer(message) {
  const asked = plainly(message);
  for (const [pattern, make] of ASKED) {
    const match = pattern.exec(asked);
    if (!match) continue;
    for (let way = make(match); way; way = way.otherwise) {
      const { name, args, say, tag = '[[list]]' } = way;
      const result = await TOOLS.find((t) => t.name === name).run(args, {});
      const { part } = takePart(tag, [{ name, result }]);
      const rows = part?.type === 'booking' ? 1 : (part?.groups ?? []).reduce((n, g) => n + (g.rows?.length ?? 0), 0);
      const reply = say(result, rows);
      if (reply) return { reply, part };
    }
  }
  return null;
}

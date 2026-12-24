import { TOOLS, todayIST } from './assistantTools';
import { takePart } from './assistantParts';
import { addDays } from './dates';

/*
  Questions so plain that no model is needed: the whole message must match, then the lookup runs and the part is drawn at once (faster, and it
  uses none of the free plan's few calls a minute). Anything else, and anything that asks for a change, goes to the model.
  Each: [pattern, (match) => ({ name, args, tag?, say(result, rows) })]. rows: how many the part shows.
*/
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dayOf = (word) => (word?.trim() === 'tomorrow' ? { day: addDays(todayIST(), 1), word: 'tomorrow' } : { day: todayIST(), word: 'today' });
const monthOf = (word) => (word === 'next' ? { month: 'next', word: 'next month' } : { month: 'this', word: 'this month' });

const ASKED = [
  [/^who(?: is|s| are)? (?:arriving|coming|checking in)( today| tomorrow)?$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'arrivals_and_departures', args: { from: day }, tag: '[[list: arriving]]', say: (r, rows) => (rows ? `${plural(rows, 'booking arrives', 'bookings arrive')} ${word}.` : `Nobody arrives ${word}.`) };
  }],
  [/^who(?: is|s| are)? (?:leaving|checking out)( today| tomorrow)?$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'arrivals_and_departures', args: { from: day }, tag: '[[list: leaving]]', say: (r, rows) => (rows ? `${plural(rows, 'booking leaves', 'bookings leave')} ${word}.` : `Nobody leaves ${word}.`) };
  }],
  [/^(?:(?:show|read|give|tell)(?: me)? )?(?:are there )?(?:any |all )?(?:the )?(?:todays )?notes(?: for)?( today| tomorrow)?$/, ([, w]) => {
    const { day, word } = dayOf(w);
    return { name: 'list_bookings', args: { from: day, to: day, with_notes: true }, say: (r, rows) => (rows ? `${plural(rows, 'booking has', 'bookings have')} a note ${word}.` : `No notes ${word}.`) };
  }],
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
    const { name, args, say, tag = '[[list]]' } = make(match);
    const result = await TOOLS.find((t) => t.name === name).run(args, {});
    const { part } = takePart(tag, [{ name, result }]);
    const rows = part?.type === 'booking' ? 1 : (part?.groups ?? []).reduce((n, g) => n + (g.rows?.length ?? 0), 0);
    return { reply: say(result, rows), part };
  }
  return null;
}

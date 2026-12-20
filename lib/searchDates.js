import { addDays, diffDays, fmtDayMonth, fmtShort, today, weekdayIndex } from './dates';
import { parseDay, parseSpan } from './naturalDate';

// Date words in the search box: "tomorrow", "day after", "this week", "fri", "dec 24 to dec 28". Returns the matching rows, best first:
// { key, label, from, to } with from/to as YYYY-MM-DD, both inclusive (the same day twice for one day). The sentence grammar itself
// lives in naturalDate.js; here are only the week phrases (a week runs Monday to Sunday, as everywhere in the app) and the
// suggestions for a half-typed word.
const weekOf = (base, shift) => {
  const from = addDays(base, -weekdayIndex(base) + shift * 7);
  return { from, to: addDays(from, 6) };
};
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

// Each phrase: the words that start it, the label, and the days. A phrase shows once the typed text is the start of any of its words.
const phrases = (base) => {
  const day = (n) => ({ from: addDays(base, n), to: addDays(base, n) });
  const weekend = (shift) => {
    const monday = weekOf(base, shift).from;
    return { from: addDays(monday, 5), to: addDays(monday, 6) };
  };
  return [
    { words: ['today'], label: 'Today', ...day(0) },
    { words: ['tomorrow', 'tmrw'], label: 'Tomorrow', ...day(1) },
    { words: ['day after tomorrow', 'day after'], label: 'Day after tomorrow', ...day(2) },
    { words: ['yesterday'], label: 'Yesterday', ...day(-1) },
    { words: ['this week'], label: 'This week', ...weekOf(base, 0) },
    { words: ['next week'], label: 'Next week', ...weekOf(base, 1) },
    { words: ['this weekend', 'weekend'], label: 'This weekend', ...weekend(0) },
    { words: ['next weekend'], label: 'Next weekend', ...weekend(1) },
    ...WEEKDAYS.map((w) => ({ words: [w], label: w[0].toUpperCase() + w.slice(1), ...day((WEEKDAYS.indexOf(w) - weekdayIndex(base) + 7) % 7) })),
  ];
};

// "15 Dec", "15 to 21 Dec", "29 Dec to 4 Jan"
export const rangeLabel = (from, to) => {
  if (from === to) return fmtShort(from);
  const [a, b] = [fmtDayMonth(from), fmtDayMonth(to)];
  return a.split(' ')[1] === b.split(' ')[1] ? `${a.split(' ')[0]} to ${b}` : `${a} to ${b}`;
};

export function searchDates(text, base = today()) {
  const typed = String(text).toLowerCase().replace(/\s+/g, ' ').trim();
  if (typed.length < 2) return [];
  const rows = [];
  const add = (key, name, from, to) => {
    if (rows.some((r) => r.from === from && r.to === to && r.name === name)) return;
    rows.push({ key, name, from, to, label: name ? `${name}, ${rangeLabel(from, to)}` : rangeLabel(from, to) });
  };
  for (const p of phrases(base)) {
    // A word is matched whole at two letters ("to" is too loose), and as a start from three.
    const hit = p.words.some((w) => w === typed || (typed.length >= 3 && w.startsWith(typed)));
    if (hit) add(p.label, p.label, p.from, p.to);
  }
  if (!rows.length && /\d|^(next|this|in)\b/.test(typed)) {
    const span = parseSpan(typed, base);
    if (span) add(`${span.from}-${span.to}`, '', span.from, span.to);
  }
  if (!rows.length && /^(next|this) \w+/.test(typed)) {
    const one = parseDay(typed, base);
    if (one) add(one, '', one, one);
  }
  return rows.slice(0, 4).map((r) => ({ ...r, key: `${r.key}`, days: diffDays(r.from, r.to) + 1 }));
}

const MAX_SPAN = 92; // the longest run the calendar shows, as in useCalendarParams

// The calendar address for a day (the Day view) or a run of days (the timeline, as wide as the run).
export const calendarPath = ({ from, to }) => (from === to ? `/?view=day&date=${from}` : `/?view=timeline&date=${from}&span=${Math.min(diffDays(from, to) + 1, MAX_SPAN)}`);

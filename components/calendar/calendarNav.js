import { addDays, addMonths, fmtDayMonth, fmtDayMonthYear, fmtLong, fmtMonth, fmtShort } from '../../lib/dates';

// The date shown after pressing previous (dir -1) or next (dir +1) in the current view.
export function stepDate(view, date, span, dir) {
  if (view === 'timeline') return addDays(date, dir * span);
  if (view === 'day') return addDays(date, dir);
  return addMonths(date, dir);
}

// An upright phone's heading, short enough never to be cut: the month of the first day in view (the year apart, so it can be left
// off on a narrow phone), or on the Day tab the day itself ("Wed 23 Dec").
export function phoneTitle(view, date) {
  if (view === 'day') return { main: fmtShort(date).replace(',', ''), year: '' };
  const [main, year] = fmtMonth(date).split(' ');
  return { main, year };
}

// The heading for the current view.
export function calendarTitle(view, date, span) {
  if (view === 'timeline') return `${fmtDayMonth(date)} to ${fmtDayMonthYear(addDays(date, span - 1))}`;
  if (view === 'day') return fmtLong(date);
  return fmtMonth(date);
}

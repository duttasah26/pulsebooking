import { diffDays } from '../../../lib/dates';

// Sizes in px. The grid has two layouts:
//   rows (timeline):  rooms down the side, days across
//   cols (month):     days down the side, rooms across
export const LABEL = 64; // label column in the timeline (a room number in 16px type fits, and a phone keeps its width for the days)
export const HEAD = 48; // header row in the timeline (weekday in 14px over the day in 16px)
export const DATE_LABEL = 116; // date column in the month sheet (one line: "Thu 1 Oct", 14px)
export const LOW_HEAD = 32; // the same on one line, for a phone held sideways, so every room fits
export const TIGHT_ROW = 24; // rows this short or shorter give the bar all but 1px, so a name is never sliced
export const MONTH_HEAD = 38; // room header row in the month sheet
const GAP = 3; // space around a bar

// Minimum cell width (cells stretch to fill the width) and fixed cell height. Short rows fit a month with little scrolling.
export const cellSize = (rows) => ({ cellW: rows ? 44 : 60, cellH: rows ? 44 : 34 });

// CSS grid placement of cell (r, i), spanning len cells along the day axis.
export const placeAt = (rows, r, i, len = 1) =>
  rows
    ? { gridRow: r + 2, gridColumn: len > 1 ? `${i + 2} / span ${len}` : i + 2 }
    : { gridColumn: r + 2, gridRow: len > 1 ? `${i + 2} / span ${len}` : i + 2 };

// fill: the rooms are shorter than the window (rows are at their tallest, or the view is zoomed out), so the rows share what is left
// instead of leaving a white gap under the last room. Otherwise the rows are exactly cellH, whatever is inside them.
export function gridTemplate({ rows, n, rooms, cellW, cellH, fill = false, head = HEAD }) {
  return rows
    ? { gridTemplateColumns: `${LABEL}px repeat(${n}, minmax(${cellW}px, 1fr))`, gridTemplateRows: `${head}px repeat(${rooms.length}, ${fill ? `minmax(${cellH}px, 1fr)` : `${cellH}px`})` }
    : { gridTemplateColumns: `${DATE_LABEL}px repeat(${rooms.length}, minmax(${cellW}px, 1fr))`, gridTemplateRows: `${MONTH_HEAD}px repeat(${n}, ${cellH}px)` };
}

// The grid is exactly as wide as its columns need, never as wide as its longest booking name. (min-width: max-content
// used to let one long name stretch every column, so the calendar looked zoomed in on a few rooms.)
export const gridMinWidth = ({ rows, n, rooms, cellW }) => (rows ? LABEL + n * cellW : DATE_LABEL + rooms.length * cellW);

// "14:30" as a share of the day (0 to 1), or `fallback` when there is no time.
export const dayFraction = (time, fallback) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return m ? Math.min(1, (Number(m[1]) * 60 + Number(m[2])) / 1440) : fallback;
};

const MIN_LEN = 0.4; // a bar is never shorter than this share of a cell

// Where a stay is drawn: from the check-in time on the arrival day to the check-out time on the departure day (a share
// of each day's cell), so a bar's length shows how long the stay really is, and a guest leaving at 11:00 and another
// arriving at 14:00 leave a small gap on the turnover day. fIn and fOut are those times as shares of the day.
// Returns null when the stay is off screen.
export function barGeometry({ rows, start, n, cellH }, checkIn, checkOut, fIn = 0.5, fOut = 0.5) {
  const first = diffDays(start, checkIn);
  const out = diffDays(start, checkOut);
  if (out < 0 || first >= n) return null;
  const a = Math.max(0, first);
  const e = Math.min(n - 1, out);
  const len = e - a + 1;
  const halfStart = first >= 0;
  const halfEnd = out <= n - 1;
  let from = halfStart ? fIn : 0;
  const to = halfEnd ? fOut : 1;
  if (len - 1 + to - from < MIN_LEN) from = Math.max(0, len - 1 + to - MIN_LEN); // keep very short stays visible
  // `before` and `after` are how far the bar starts after the cell edge and ends before the other edge.
  const before = !halfStart ? `${GAP}px` : rows ? `calc(${(from * 100) / len}% + 1px)` : `${cellH * from + 1}px`;
  const after = !halfEnd ? `${GAP}px` : rows ? `calc(${((1 - to) * 100) / len}% + 1px)` : `${cellH * (1 - to) + 1}px`;
  // Short rows: the bar fills its row but for 1px (under 18px only the top one), and `inner` is what is left inside its border.
  const tight = rows && cellH <= TIGHT_ROW;
  const under = cellH < 18 ? 0 : 1;
  const margin = rows
    ? { margin: GAP, marginTop: tight ? 1 : GAP, marginBottom: tight ? under : GAP, marginLeft: before, marginRight: after } // all four named: React loses a side it stops naming
    : { margin: GAP, marginTop: before, marginBottom: after };
  return { a, len, cutStart: !halfStart, cutEnd: !halfEnd, margin, ...(tight ? { tight, inner: cellH - 1 - under - 2 } : null) };
}

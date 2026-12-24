import { useSettings } from '../../SettingsProvider';
import { roomShade } from '../../../lib/colors';
import { dayOfMonth, fmtDayMonth, fmtMonthShort, fmtWeekday, isWeekend } from '../../../lib/dates';

// Day headers and room numbers are one tab stop each; the arrow keys (and Home and End) move along them, as in a toolbar.
function arrowNav(group, prev, next) {
  return (e) => {
    const k = e.key;
    if (k !== prev && k !== next && k !== 'Home' && k !== 'End') return;
    const list = [...document.querySelectorAll(`[data-hdr="${group}"]`)];
    const at = list.indexOf(e.currentTarget);
    const to = k === 'Home' ? 0 : k === 'End' ? list.length - 1 : k === next ? at + 1 : at - 1;
    const el = list[Math.max(0, Math.min(list.length - 1, to))];
    if (!el) return;
    e.preventDefault();
    el.focus();
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
}

const tint = (d) => (isWeekend(d) ? 'bg-surface-2' : 'bg-surface');

// The empty top-left square. It stays put while the grid scrolls in both directions.
export function GridCorner() {
  return <div className="sticky left-0 top-0 z-[3] border-b border-r border-line bg-surface" style={{ gridRow: 1, gridColumn: 1 }} />;
}

// Column header in the timeline: weekday (or month name) over the day number.
// Today's cell holds the today stamp, a block of its own inside the cell, so nothing scrolling underneath shows at its corners.
export function DayHeader({ d, i, isToday, spot = false, onPick, narrow = false, phone = false }) {
  const Tag = onPick ? 'button' : 'div';
  return (
    <Tag
      data-day={d}
      type={onPick ? 'button' : undefined}
      onClick={onPick}
      title={onPick ? 'Highlight this day' : undefined}
      data-hdr={onPick ? 'day' : undefined}
      tabIndex={onPick ? (i === 0 ? 0 : -1) : undefined}
      onKeyDown={onPick ? arrowNav('day', 'ArrowLeft', 'ArrowRight') : undefined}
      className={`${onPick ? 'cursor-pointer hover:brightness-95 ' : ''}sticky top-0 z-[2] flex flex-col items-center justify-center border-b border-grid-line text-sm ${spot && !isToday ? 'bg-accent-soft font-semibold text-accent-text' : `${tint(d)} text-muted`}`}
      style={{ gridRow: 1, gridColumn: i + 2 }}
    >
      <span data-today-stamp={isToday || undefined} className={`flex flex-col items-center justify-center self-stretch short:flex-row short:gap-1 ${isToday ? 'today-stamp mx-0.5 h-11 short:h-7' : ''}`}>
        <span className={narrow ? 'text-xs' : phone ? 'text-[0.8125rem] leading-4 short:text-xs' : undefined}>{i === 0 || dayOfMonth(d) === 1 ? fmtMonthShort(d) : narrow ? fmtWeekday(d).slice(0, 2) : fmtWeekday(d)}</span>
        <span className={`font-mono ${phone ? 'text-[1.0625rem] font-bold leading-5 short:text-sm' : 'text-base font-semibold short:text-sm'} ${isToday ? '' : 'text-ink'}`}>{dayOfMonth(d)}</span>
      </span>
    </Tag>
  );
}

// Row label in the month sheet, on one line: "Thu 1 Oct".
export function DayLabel({ d, i, isToday, spot = false, onPick }) {
  const Tag = onPick ? 'button' : 'div';
  return (
    <Tag
      type={onPick ? 'button' : undefined}
      onClick={onPick}
      title={onPick ? 'Highlight this day' : undefined}
      data-hdr={onPick ? 'day' : undefined}
      tabIndex={onPick ? (i === 0 ? 0 : -1) : undefined}
      onKeyDown={onPick ? arrowNav('day', 'ArrowUp', 'ArrowDown') : undefined}
      className={`${onPick ? 'cursor-pointer text-left hover:brightness-95 ' : ''}sticky left-0 z-[2] flex items-center gap-2 border-r border-t border-grid-line px-2 text-sm ${spot && !isToday ? 'bg-accent-soft font-semibold text-accent-text' : `${tint(d)} text-muted`}`}
      style={{ gridRow: i + 2, gridColumn: 1 }}
    >
      <span data-today-stamp={isToday || undefined} className={`flex items-center gap-2 ${isToday ? 'today-stamp -mx-1 h-7 px-1' : ''}`}>
        <span className="w-9 shrink-0">{fmtWeekday(d)}</span>
        <span className={`whitespace-nowrap font-mono text-sm font-semibold ${isToday ? '' : 'text-ink'}`}>{fmtDayMonth(d)}</span>
      </span>
    </Tag>
  );
}

// Room header (month sheet) or room label (timeline): a box in its floor's colour (set in Settings). While a hold is
// open it is also a button that puts the room on the hold or takes it off: that is how rooms that are not next to each
// other are picked; a room on the hold is filled with its colour at full strength.
export function RoomHead({ room, r, rows, active, onToggle, onPick, spot = false, compact = false, tiny = false }) {
  const { settings } = useSettings();
  const tone = roomShade(room, settings);
  const cls = rows
    ? `sticky left-0 z-[2] flex items-center gap-2 border-r border-t px-3 font-mono ${tiny ? 'text-xs leading-none' : compact ? 'text-sm' : 'text-base'} font-semibold transition-[background-color,color] duration-150`
    : 'sticky top-0 z-[2] flex items-center justify-center gap-2 border-b border-l font-mono text-base font-semibold transition-[background-color,color] duration-150';
  const style = {
    ...(rows ? { gridRow: r + 2, gridColumn: 1 } : { gridRow: 1, gridColumn: r + 2 }),
    backgroundColor: tone.fill,
    borderColor: tone.edge,
    ...(active ? tone.chosen : {}), // the open booking's room, or a room on the hold: its colour at full strength, no border
    ...(spot ? tone.chosen : {}), // the clicked cell's room, the same chosen look
  };
  if (!onToggle && onPick) {
    return (
      <button type="button" title={`Highlight Room ${room.number}`} onClick={onPick} data-hdr="room" tabIndex={r === 0 ? 0 : -1} onKeyDown={rows ? arrowNav('room', 'ArrowUp', 'ArrowDown') : arrowNav('room', 'ArrowLeft', 'ArrowRight')} className={`${cls} cursor-pointer hover:brightness-95`} style={style}>
        {room.number}
      </button>
    );
  }
  if (!onToggle) return <div className={cls} style={style}>{room.number}</div>;
  return (
    <button
      type="button"
      aria-pressed={active}
      title={active ? `Take Room ${room.number} off this hold` : `Hold Room ${room.number} too`}
      onClick={() => onToggle(room.id)}
      className={`${cls} cursor-pointer hover:brightness-95`}
      style={style}
    >
      {room.number}
    </button>
  );
}

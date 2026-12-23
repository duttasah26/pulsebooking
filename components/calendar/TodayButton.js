import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from '@phosphor-icons/react';
import { dayOfMonth, fmtLong, fmtWeekday, today } from '../../lib/dates';
import { useViewState } from './viewStore';

/*
  The Today button: today's date itself, so it is always on screen. Solid green while today is in view; outlined with a small arrow
  pointing back to it when it is not (up and down in the Month view, where the days run downwards). Every press stamps it (`stamp`).
*/
export default function TodayButton({ store, vertical = false, stamp = 0, onClick }) {
  const side = useViewState(store, (s) => s.side);
  const day = today();
  const Arrow = side < 0 ? (vertical ? ArrowUp : ArrowLeft) : vertical ? ArrowDown : ArrowRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Today, ${fmtLong(day).replace(',', '')}`}
      title="Go to today"
      className={`btn relative h-11 w-11 shrink-0 flex-col !gap-0 !border-2 !px-0 !font-bold lg:h-11 lg:px-0 ${
        side === 0 ? 'today-stamp !border-transparent' : '!rounded-md !border-accent !bg-transparent !text-accent-text'
      }`}
    >
      <span key={stamp} className={`flex flex-col items-center ${stamp ? 'stamp-in' : ''}`}>
        <span aria-hidden="true" className="text-xs font-semibold leading-3">{fmtWeekday(day)}</span>
        <span aria-hidden="true" className="text-lg font-bold leading-5 tabular-nums">{dayOfMonth(day)}</span>
      </span>
      {side !== 0 && <Arrow size={10} weight="bold" aria-hidden="true" className={`absolute bottom-1 ${side < 0 ? 'left-0' : 'right-0'}`} />}
    </button>
  );
}

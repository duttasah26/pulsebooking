import { dayOfMonth, fmtLong, fmtWeekday, today } from '../../lib/dates';
import { useViewState } from './viewStore';

/*
  The Today button: today's date itself, so it is always on screen. Solid green while today is in view, outlined when it is not (the
  same size and type in both, so nothing shifts). Every press stamps it (`stamp`).
*/
export default function TodayButton({ store, stamp = 0, onClick }) {
  const side = useViewState(store, (s) => s.side);
  const day = today();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${side === 0 ? '' : 'Go to '}Today, ${fmtLong(day).replace(',', '')}`}
      title="Go to today"
      className={`btn h-11 w-11 shrink-0 flex-col !gap-0 !border-2 !px-0 !font-bold lg:h-11 lg:px-0 ${
        side === 0 ? 'today-stamp !border-transparent' : '!rounded-md !border-accent !bg-transparent !text-accent-text'
      }`}
    >
      <span key={stamp} className={`flex flex-col items-center ${stamp ? 'stamp-in' : ''}`}>
        <span aria-hidden="true" className="text-xs font-semibold leading-3">{fmtWeekday(day)}</span>
        <span aria-hidden="true" className="text-lg font-bold leading-5 tabular-nums">{dayOfMonth(day)}</span>
      </span>
    </button>
  );
}

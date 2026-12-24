// The calendar before it has anything to show. The sign-in page draws it too, as the hand-over to the app (pages/login.js), so it
// takes no data and nothing else of the calendar.

// Loading looks like the calendar it will become (the Timeline: rooms down the side, days across the top, a few stays drawn
// in), so nothing jumps when the data arrives. It is still, with no shimmer.
const SKELETON_STAYS = { 1: [[3, 5]], 3: [[0, 3]], 5: [[8, 4]], 7: [[2, 6]], 9: [[10, 3]], 11: [[5, 4]], 13: [[1, 3]], 15: [[9, 5]] };
export function GridSkeleton() {
  const days = 14;
  const rooms = 18;
  return (
    <div className="rounded-lg border border-line bg-surface" aria-busy="true" aria-label="Loading calendar…">
      <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${days}, minmax(0, 1fr))`, gridTemplateRows: `2.5rem repeat(${rooms}, 1.5rem)` }}>
        <div />
        {Array.from({ length: days }, (_, i) => <div key={i} className="m-1 skeleton rounded-md" />)}
        {Array.from({ length: rooms }, (_, r) => (
          <div key={r} className="contents">
            <div className="m-0.5 skeleton rounded-md" />
            {Array.from({ length: days }, (_, c) => {
              const stay = (SKELETON_STAYS[r] ?? []).find(([col, len]) => c >= col && c < col + len);
              return <div key={c} className={`m-0.5 rounded-md ${stay ? 'skeleton' : 'bg-surface-2/40'}`} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// The whole page before it is ready, in the shape of the real one: title row, view row, the tool column, the calendar and the
// right column (the Today panel on wide screens).
export default function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading calendar…">
      <div className="flex flex-wrap items-center gap-2">
        {[9, 16, 9, 24].map((w, i) => <div key={i} className="h-9 rounded-lg skeleton" style={{ width: `${w * 4}px` }} />)}
        <div className="h-8 w-56 rounded-lg skeleton" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[28, 20, 32, 20, 12, 16, 16, 20].map((w, i) => <div key={i} className="h-8 rounded-lg skeleton" style={{ width: `${w * 4}px` }} />)}
      </div>
      <div className="flex gap-4">
        <div className="hidden h-[26rem] w-[4.5rem] rounded-lg skeleton lg:block" />
        <div className="min-w-0 flex-1">
          <GridSkeleton />
        </div>
        <div className="hidden h-44 w-11 rounded-lg skeleton lg:block" />
      </div>
    </div>
  );
}

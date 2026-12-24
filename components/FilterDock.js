import { useState } from 'react';
import { CaretUp, Funnel, X } from '@phosphor-icons/react';
import Dock from './Dock';
import Sheet, { SheetDefaults } from './Sheet';
import RollNumber from './RollNumber';

// Filters and sort as a dock: on wide screens a panel on the right that folds to a tab. On a tablet a row above the list
// that says what is chosen and opens the filters in a sheet, closed with its X, a tap outside or Escape. `summary` is a short reminder
// of what is chosen ("Upcoming, Check-in date"). Phones have their own pieces below: one Filter button beside the search.
export default function FilterDock({ wide, open, onToggle, summary, children }) {
  const [sheet, setSheet] = useState(false);
  if (wide) {
    return (
      <Dock open={open} onToggle={onToggle} label="Filters and sort" title="Filter & Sort" tab="Filter & Sort">
        {children}
      </Dock>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={sheet}
        onClick={() => setSheet(true)}
        className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-4 py-2 text-left text-base font-semibold transition-colors duration-150 hover:bg-surface-2"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Funnel size={20} aria-hidden="true" className="shrink-0" />
          <span className="shrink-0 whitespace-nowrap">Filter &amp; Sort</span>
          <span className="min-w-0 font-normal leading-snug text-muted">{summary}</span>
        </span>
        <CaretUp size={16} aria-hidden="true" className="shrink-0" />
      </button>
      {sheet && (
        <Sheet title="Filter & Sort" onClose={() => setSheet(false)}>
          <div className="rounded-lg border border-line bg-surface p-4">{children}</div>
        </Sheet>
      )}
    </>
  );
}

// A phone: the one place for filters. A funnel and the word "Filter", with the number of filters on, opening a sheet that holds
// everything; at its foot Clear and "Show 14 Guests", the number following the choices.
export function PhoneFilter({ activeCount, onClear, count, one, many, children }) {
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={sheet} aria-label={activeCount ? `Filter, ${activeCount} on` : 'Filter'} onClick={() => setSheet(true)} className={`btn min-h-12 shrink-0 gap-2 px-3 ${sheet ? 'btn-on' : ''}`}>
        <Funnel size={20} weight={activeCount ? 'fill' : 'regular'} aria-hidden="true" />
        Filter
        {activeCount > 0 && <span className="grid min-w-6 place-items-center rounded-sm bg-bar px-1 text-[0.9375rem] font-semibold tabular-nums text-on-ink"><RollNumber value={activeCount} /></span>}
      </button>
      {sheet && (
        <SheetDefaults.Provider value={{ tall: true }}>
          <Sheet
            title="Filter"
            onClose={() => setSheet(false)}
            footer={
              <div className="flex gap-2">
                <button type="button" className="btn btn-quiet btn-lg shrink-0 px-4" disabled={!activeCount} onClick={onClear}>Clear</button>
                <button type="button" className="btn btn-primary btn-lg min-w-0 flex-1" onClick={() => setSheet(false)}>
                  <span>Show <RollNumber value={count} /> {count === 1 ? one : many}</span>
                </button>
              </div>
            }
          >
            {children}
          </Sheet>
        </SheetDefaults.Provider>
      )}
    </>
  );
}

// The filters that are on, each a chip that one tap removes, and Clear All. Nothing at all when none are on.
export function FilterChips({ fields, onClearAll }) {
  const on = fields.filter((f) => f.on);
  if (!on.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 py-1" role="group" aria-label="Filters on">
      {on.map((f) => {
        const words = f.chip ?? `${f.label}: ${f.value}`;
        return (
          <button key={f.key} type="button" onClick={f.clear} aria-label={`Remove the filter ${words}`} className="btn animate-fade max-w-full gap-2 px-3">
            <span className="min-w-0 truncate">{words}</span>
            <X size={16} weight="bold" aria-hidden="true" className="text-muted" />
          </button>
        );
      })}
      <button type="button" className="btn btn-quiet px-3" onClick={onClearAll}>Clear All</button>
    </div>
  );
}

// The "More filters" section of the phone's sheet: every filter with its own editor, open and labelled.
export function MoreFilters({ fields }) {
  return fields.map((f) => (
    <div key={f.key} role="group" aria-label={f.label}>
      {!f.titled && (
        <p className="t-group mb-2 flex items-center gap-2">
          {f.Icon && <f.Icon size={16} aria-hidden="true" />}
          {f.label}
        </p>
      )}
      {f.render({ close: () => {}, inline: true })}
    </div>
  ));
}

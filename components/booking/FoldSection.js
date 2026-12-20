import { CaretDown } from '@phosphor-icons/react';

// One row of a folding form: the name on the left, a one-line summary of what is set now, and a chevron (up when open).
// The fields stay mounted while folded (hidden), so nothing typed or picked is lost by closing a section.
// problem: a short text shown in the header, in red, when this section holds what is wrong. Rows sit inside one bordered
// container (see FoldGroup), divided by 1px lines, never as cards.
export function FoldGroup({ children }) {
  return <div className="divide-y divide-line rounded-lg border border-line bg-surface">{children}</div>;
}

export default function FoldSection({ id, icon: Icon, title, summary, problem, open, onToggle, children }) {
  return (
    <section>
      <h3>
        <button
          type="button"
          id={`${id}-head`}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={onToggle}
          className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-2"
        >
          {Icon && <Icon size={20} aria-hidden="true" className="shrink-0 text-muted dark:text-ink/70" />}
          <span className="shrink-0 text-[1.0625rem] font-semibold leading-6 text-ink">{title}</span>
          <span className={`flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden text-base ${problem ? 'font-medium text-danger' : 'text-muted'}`}>
            <span className="min-w-0 truncate">{problem || (open ? '' : summary)}</span>
          </span>
          <CaretDown size={20} aria-hidden="true" className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={`${id}-body`} role="region" aria-labelledby={`${id}-head`} hidden={!open} className="space-y-4 px-4 pb-4 pt-1">
        {children}
      </div>
    </section>
  );
}

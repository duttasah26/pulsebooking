import { useState } from 'react';
import { CaretDown } from '@phosphor-icons/react';

// One row of a folding form: the name on the left, a one-line summary of what is set now, and a chevron (up when open).
// The body opens by height (grid rows 0fr to 1fr). The fields stay mounted while folded (out of reach), so nothing typed or picked is
// lost by closing a section.
// problem: a short text shown in the header, in red, when this section holds what is wrong. Rows sit inside one bordered
// container (see FoldGroup), divided by 1px lines, never as cards.
// stacked (phones): 64px rows with the name over what is set now, in full; the header of an open section stays at the top while its body scrolls,
// except while a field in it is being typed in: with the keyboard up there is no room for both, and the header would cover the field.
export function FoldGroup({ children }) {
  return <div className="divide-y divide-line rounded-lg border border-line bg-surface">{children}</div>;
}

export default function FoldSection({ id, icon: Icon, title, summary, problem, open, onToggle, stacked = false, children }) {
  // Clipped while folded or on the move only: once open, rings and lists may reach past its edges.
  const [settled, setSettled] = useState(open);
  if (!open && settled) setSettled(false);
  return (
    <section className={stacked ? '[&:has(:is(input,select,textarea):focus)>h3]:static' : undefined}>
      <h3 className={stacked && open ? 'sticky -top-4 z-10 rounded-lg bg-surface' : undefined}>
        <button
          type="button"
          id={`${id}-head`}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={onToggle}
          className={`press-row flex w-full items-center gap-3 rounded-lg px-4 py-2 text-left active:bg-surface-2 ${stacked ? 'min-h-16' : 'min-h-12'}`}
        >
          {Icon && <Icon size={20} aria-hidden="true" className="shrink-0 text-muted dark:text-ink/70" />}
          {stacked ? (
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold leading-6 text-ink">{title}</span>
              <span className={`flex min-w-0 flex-wrap items-center gap-2 break-words text-[0.9375rem] leading-5 ${problem ? 'font-medium text-danger' : 'text-muted'}`}>{problem || summary}</span>
            </span>
          ) : (
            <>
            <span className="min-w-0 text-[1.0625rem] font-semibold leading-6 text-ink">{title}</span>
            <span className={`flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden text-base ${problem ? 'font-medium text-danger' : 'text-muted'}`}>
              <span key={problem || (open ? 'open' : 'closed')} className="flex min-w-0 animate-fade items-center justify-end gap-2">
                <span className="min-w-0 truncate">{problem || (open ? '' : summary)}</span>
              </span>
            </span>
            </>
          )}
          <CaretDown size={20} aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-200 ease-(--ease-in-out) motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div
        id={`${id}-body`}
        role="region"
        aria-labelledby={`${id}-head`}
        inert={open ? undefined : ''}
        onTransitionEnd={(e) => { if (e.target === e.currentTarget && open) setSettled(true); }}
        className={`grid transition-[grid-template-rows,visibility] duration-250 ease-(--ease-in-out) motion-reduce:transition-none ${open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}
      >
        <div className={`min-h-0 min-w-0 ${settled ? '' : 'overflow-clip'}`}>
          <div className="space-y-4 px-4 pb-4 pt-1">{children}</div>
        </div>
      </div>
    </section>
  );
}

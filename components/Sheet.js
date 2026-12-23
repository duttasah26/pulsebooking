import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLeave } from './useLeave';
import { CaretDown, Plus, X } from '@phosphor-icons/react';

// Bottom sheet on phones (also a phone held sideways, which is wide but short), right-hand panel on tablets and desktop.
// locked: a form being filled in. A tap outside it or Escape does not close it (the X and Cancel still do), so typing is never lost by accident.
// leaving: pass it (with a close that already waits for the exit) to animate every way out, such as a Cancel inside the
// form; without it the sheet animates its own backdrop, X and Escape.
// modeless: on a tablet or desktop the panel is not modal: no dimming scrim, the page behind it stays usable (a booking in a list can be
// pressed to swap the panel), the page scrolls, and focus is not trapped. On a phone it is still a modal bottom sheet. Supplementary details
// (a booking) are modeless; a form being filled in stays modal.
// dockable: on a phone a button in the header hides the sheet (it slides down) into the New Booking button (upright: over the tab bar's centre button;
// sideways: at the bottom right), which then shows a small 1 (one unfinished booking); tapping it slides the sheet up again. The sheet stays
// mounted (only hidden by CSS, see styles/interactions.css), so what was typed is kept. Wide screens show neither.
const phoneish = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 500px)').matches;
const sideBySide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

// Set around a sheet that takes another's place (a loading sheet, then the loaded one: components/guests/GuestSheet.js).
// still: no entrance, it is already there. tall: full height from the first frame, so nothing resizes when the content arrives.
export const SheetDefaults = createContext({});

export default function Sheet({ title, onClose: closeNow, children, footer, actions, locked = false, wide = false, modeless = false, dockable = false, leaving: leavingProp }) {
  const defaults = useContext(SheetDefaults);
  const { still = false, tall = false } = dockable ? {} : defaults;
  const [ownLeaving, ownClose] = useLeave(closeNow);
  const leaving = leavingProp ?? ownLeaving;
  const [docked, setDocked] = useState(false);
  const [docking, setDocking] = useState(false); // sliding away, about to be hidden
  const dockTimer = useRef(null);
  useEffect(() => () => clearTimeout(dockTimer.current), []);
  const dockBtn = useRef(null);
  const panelRef = useRef(null);
  const onClose = leavingProp === undefined ? ownClose : closeNow;
  // Focus moves into the dialog when it opens, Tab stays inside it, and focus goes back to where it was when it closes.
  const root = useRef(null);
  useEffect(() => {
    if (modeless && sideBySide()) return undefined; // a side panel does not take the focus from the list beside it
    const before = document.activeElement;
    root.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const keepFocus = (e) => {
    if (e.key !== 'Tab' || !root.current || (modeless && sideBySide())) return;
    const items = [...root.current.querySelectorAll('a[href], button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !locked && onClose();
    window.addEventListener('keydown', onKey);
    const lock = !(modeless && sideBySide()) && !(docked && phoneish()); // the page behind a side panel, or behind a docked sheet, keeps scrolling
    const prev = document.body.style.overflow;
    if (lock) document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      if (lock) document.body.style.overflow = prev;
    };
  }, [onClose, locked, modeless, docked]);

  const dock = (on) => {
    if (on) {
      setDocking(true);
      dockTimer.current = setTimeout(() => {
        setDocking(false);
        setDocked(true);
        requestAnimationFrame(() => dockBtn.current?.focus({ preventScroll: true }));
      }, 190); // the slide down (.animate-sheet-out)
    } else {
      setDocked(false); // shown again, .animate-sheet slides it up
      requestAnimationFrame(() => root.current?.focus({ preventScroll: true }));
    }
  };
  // The panel's own movement: the opaque slide from the bottom edge (side edge on wide screens). It never fades or scales.
  const away = leaving || docking;
  const panelAnim = away ? 'animate-sheet-out' : still ? '' : 'animate-sheet';
  const scrimAnim = away ? 'animate-scrim-out' : still ? '' : 'animate-scrim';

  const node = (
    <div ref={root} tabIndex={-1} onKeyDown={keepFocus} data-sheet-root data-docked={docked ? '' : undefined} className={`fixed inset-0 z-40 flex items-end outline-none md:justify-end short:justify-center short:pl-[env(safe-area-inset-left)] short:pr-[env(safe-area-inset-right)] ${modeless ? 'md:pointer-events-none' : ''}`} role="dialog" aria-modal={!modeless && !docked} aria-label={title}>
      <button type="button" aria-label="Close" tabIndex={-1} className={`absolute inset-0 bg-[rgb(var(--shadow-rgb)/0.35)] ${modeless ? 'md:hidden' : ''} ${scrimAnim}`} data-sheet-scrim onClick={locked ? undefined : onClose} />
      <div ref={panelRef} data-sheet-panel className={`${panelAnim} relative flex max-h-[92dvh] ${tall ? 'h-[92dvh]' : ''} w-full flex-col rounded-t-2xl bg-surface shadow-lg md:h-full md:max-h-none ${modeless ? 'md:pointer-events-auto md:border-l md:border-line' : ''} ${wide ? 'md:max-w-2xl' : 'md:max-w-md'} md:rounded-none md:border-l md:border-line short:h-auto short:max-h-[96dvh] short:max-w-3xl short:rounded-t-2xl`}>
        <div className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="t-title min-w-0 truncate">{title}</h2>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            {dockable && (
              <button type="button" className="btn btn-quiet btn-icon text-muted" data-sheet-dock-btn onClick={() => dock(true)} aria-label="Hide booking form" title="Hide booking form">
                <CaretDown size={20} weight="bold" />
              </button>
            )}
            <button type="button" className="btn btn-quiet btn-icon text-muted" onClick={onClose} aria-label="Close">
              <X size={20} weight="bold" />
            </button>
          </div>
        </div>
        <div className={`no-scrollbar flex flex-1 flex-col overflow-y-auto bg-canvas overscroll-contain scroll-pb-24 px-4 pt-4 pb-4 [&:has(.sticky.bottom-0)]:pb-0`} data-scroll-body>{children}</div>
        {footer && (
          <div className="border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </div>
      {dockable && (
        <button
          ref={dockBtn}
          type="button"
          data-sheet-dock
          onClick={() => dock(false)}
          aria-label="Show the unfinished new booking"
          title="Show the unfinished new booking"
          className={`btn btn-primary tab-new tab-new-dock z-40 ${docked ? '' : 'invisible'}`}
        >
          <Plus size={28} weight="bold" aria-hidden="true" />
          <span aria-hidden="true" className={`absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-ink text-xs font-semibold leading-none text-canvas ring-2 ring-canvas`}>1</span>
        </button>
      )}
    </div>
  );
  const tree = node;
  // On the body, outside the page's own stacking: the sheet (and its scrim) then covers the bottom tab bar too.
  return typeof document === 'undefined' ? tree : createPortal(tree, document.body);
}

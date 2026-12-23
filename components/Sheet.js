import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLeave } from './useLeave';
import { useRubberBand } from '../lib/useRubberBand';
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
// On a phone the header can be dragged down: the sheet follows the finger and the dim behind fades with it. Past 120px, or on a quick
// flick, it closes (a dockable one hides); otherwise it springs back. A form that has been typed in only springs back.
// tall: full height, from its own height to it in one move (a phone form being edited), so folding and unfolding inside moves nothing.
// asks: what is inside asks before it is closed with changes, so a drag down goes to onClose even when something was typed.
// The body rubber bands past its ends. A form marks the part above its pinned buttons with data-rubber, so the buttons stay put.
const phoneish = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 500px)').matches;
const sideBySide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

// Set around a sheet that takes another's place (a loading sheet, then the loaded one: components/guests/GuestSheet.js).
// still: no entrance, it is already there. tall: full height from the first frame, so nothing resizes when the content arrives.
export const SheetDefaults = createContext({});

export default function Sheet({ title, onClose: closeNow, children, footer, actions, locked = false, wide = false, modeless = false, dockable = false, leaving: leavingProp, tall: tallProp = false, asks = false }) {
  const defaults = useContext(SheetDefaults);
  const { still = false, tall: tallDefault = false } = dockable ? {} : defaults;
  const tall = tallProp || tallDefault;
  const [ownLeaving, ownClose] = useLeave(closeNow);
  const leaving = leavingProp ?? ownLeaving;
  const [docked, setDocked] = useState(false);
  const [docking, setDocking] = useState(false); // sliding away, about to be hidden
  const dockTimer = useRef(null);
  useEffect(() => () => clearTimeout(dockTimer.current), []);
  const dockBtn = useRef(null);
  const panelRef = useRef(null);
  const onClose = leavingProp === undefined ? ownClose : closeNow;
  // Going to or from full height is one move of the top edge, on the sheet's own curve.
  const height = useRef({ tall, px: 0 });
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const was = height.current;
    const px = panel.offsetHeight;
    height.current = { tall, px };
    if (was.tall === tall || !was.px || was.px === px || !phoneish() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Growing, the taller sheet rises from where the top edge was; shrinking, its height comes down (moving it would lift it off the floor).
    panel.animate(px > was.px ? [{ translate: `0 ${px - was.px}px` }, { translate: '0 0' }] : [{ height: `${was.px}px` }, { height: `${px}px` }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  });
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
  // Drag down on the header.
  const scrimRef = useRef(null);
  const bodyRef = useRef(null);
  const contentRef = useRef(null);
  const drag = useRef(null);
  const dirty = useRef(false); // something was typed in a form in this sheet
  const rubber = useMemo(() => ({
    get current() {
      const root = contentRef.current;
      if (!root) return null;
      // Pinned buttons with nothing marked to move: move nothing, rather than carry the buttons off with the content.
      return [...root.querySelectorAll('[data-rubber]')].find((el) => el.offsetParent) ?? (root.querySelector('.sticky.bottom-0') ? document.createElement('div') : root);
    },
  }), []);
  useRubberBand(bodyRef, { target: rubber });
  const settle = () => {
    for (const el of [panelRef.current, scrimRef.current]) {
      if (el) el.style.transition = el.style.translate = el.style.opacity = '';
    }
  };
  const dragStart = (e) => {
    drag.current = null;
    const panel = panelRef.current;
    if (!phoneish() || leaving || docking || e.touches.length > 1 || e.target.closest('button, a, input, select')) return;
    const { clientY: y } = e.touches[0];
    const box = panel.getBoundingClientRect();
    // Caught while still sliding in: carry on from where it is.
    drag.current = { from: y, base: Math.max(0, box.bottom - window.innerHeight), height: box.height, y, t: e.timeStamp, speed: 0, at: 0, moved: false };
  };
  const dragMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const { clientY: y } = e.touches[0];
    if (!d.moved && Math.abs(y - d.from) < 6) return;
    d.moved = true;
    d.speed = (y - d.y) / Math.max(1, e.timeStamp - d.t);
    d.y = y;
    d.t = e.timeStamp;
    d.at = Math.max(0, d.base + y - d.from);
    panelRef.current.style.transition = 'none';
    panelRef.current.style.translate = `0 ${d.at}px`;
    if (scrimRef.current) {
      scrimRef.current.style.transition = 'none';
      scrimRef.current.style.opacity = String(Math.max(0, 1 - d.at / d.height));
    }
  };
  const dragEnd = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const flick = d.at > 24 && d.speed > 0.5 && e.timeStamp - d.t < 100;
    const close = e.type === 'touchend' && (d.at > 120 || flick);
    const keep = !dockable && !asks && dirty.current && panelRef.current.querySelector('form');
    if (close && !keep) {
      // The inline position stays until the leaving class is on (below), so it goes on down from under the finger.
      if (dockable) dock(true);
      else onClose();
      setTimeout(() => panelRef.current && !panelRef.current.classList.contains('animate-sheet-out') && settle(), 250); // refused: put it back
      return;
    }
    panelRef.current.style.transition = 'translate 260ms var(--ease-out)';
    panelRef.current.style.translate = '';
    if (scrimRef.current) {
      scrimRef.current.style.transition = 'opacity 260ms var(--ease-out)';
      scrimRef.current.style.opacity = '';
    }
  };

  // The panel's own movement: the opaque slide from the bottom edge (side edge on wide screens). It never fades or scales.
  const away = leaving || docking;
  const panelAnim = away ? 'animate-sheet-out' : still ? '' : 'animate-sheet';
  const scrimAnim = away ? 'animate-scrim-out' : still ? '' : 'animate-scrim';
  useLayoutEffect(() => {
    if (away) settle();
  }, [away]);

  const node = (
    <div ref={root} tabIndex={-1} onKeyDown={keepFocus} data-sheet-root data-docked={docked ? '' : undefined} className={`fixed inset-0 z-40 flex items-end outline-none md:justify-end short:justify-center short:pl-[env(safe-area-inset-left)] short:pr-[env(safe-area-inset-right)] ${modeless ? 'md:pointer-events-none' : ''}`} role="dialog" aria-modal={!modeless && !docked} aria-label={title}>
      <button ref={scrimRef} type="button" aria-label="Close" tabIndex={-1} className={`absolute inset-0 bg-[rgb(var(--shadow-rgb)/0.35)] ${modeless ? 'md:hidden' : ''} ${scrimAnim}`} data-sheet-scrim onClick={locked ? undefined : onClose} />
      <div ref={panelRef} data-sheet-panel className={`${panelAnim} relative flex max-h-[92dvh] ${tall ? 'h-[92dvh] short:!h-[96dvh]' : ''} w-full flex-col rounded-t-2xl bg-surface shadow-lg md:h-full md:max-h-none ${modeless ? 'md:pointer-events-auto md:border-l md:border-line' : ''} ${wide ? 'md:max-w-2xl' : 'md:max-w-md'} md:rounded-none md:border-l md:border-line short:h-auto short:max-h-[96dvh] short:max-w-3xl short:rounded-t-2xl`}>
        <div
          data-sheet-head
          onTouchStart={dragStart}
          onTouchMove={dragMove}
          onTouchEnd={dragEnd}
          onTouchCancel={dragEnd}
          className="relative flex min-h-16 items-center justify-between gap-3 border-b border-line px-4 py-2 max-md:touch-none short:touch-none"
        >
          <span aria-hidden="true" className="absolute left-1/2 top-1 h-1 w-12 -translate-x-1/2 rounded-sm bg-field-line md:hidden short:block" />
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
        <div ref={bodyRef} onInput={() => { dirty.current = true; }} className={`no-scrollbar flex flex-1 flex-col overflow-y-auto overflow-x-hidden bg-canvas overscroll-contain scroll-pb-24 px-4 pt-4 pb-4 [&:has(.sticky.bottom-0)]:pb-0`} data-scroll-body>
          <div ref={contentRef} className="flex flex-[1_0_auto] flex-col">{children}</div>
        </div>
        {footer && (
          <div data-sheet-foot className="border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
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
          <span aria-hidden="true" className={`absolute -right-1 -top-1 grid size-6 place-items-center rounded-full bg-ink text-xs font-semibold leading-none text-canvas ring-2 ring-canvas ${docked ? 'stamp-in' : ''}`}>1</span>
        </button>
      )}
    </div>
  );
  const tree = node;
  // On the body, outside the page's own stacking: the sheet (and its scrim) then covers the bottom tab bar too.
  return typeof document === 'undefined' ? tree : createPortal(tree, document.body);
}

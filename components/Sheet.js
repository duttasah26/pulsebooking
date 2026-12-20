import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useLeave } from './useLeave';
import { CaretDown, Plus, X } from '@phosphor-icons/react';

// Bottom sheet on phones (also a phone held sideways, which is wide but short), right-hand panel on tablets and desktop.
// locked: a form being filled in. A tap outside it or Escape does not close it (the X and Cancel still do), so typing is never lost by accident.
// leaving: pass it (with a close that already waits for the exit) to animate every way out, such as a Cancel inside the
// form; without it the sheet animates its own backdrop, X and Escape.
// modeless: on a tablet or desktop the panel is not modal: no dimming scrim, the page behind it stays usable (a booking in a list can be
// pressed to swap the panel), the page scrolls, and focus is not trapped. On a phone it is still a modal bottom sheet. Supplementary details
// (a booking) are modeless; a form being filled in stays modal.
// dockable: on a phone (or a phone held sideways) the sheet opens out of the round New Booking button at the bottom right, and a button in the header
// shrinks it back into that button, which then shows a small 1 (one unfinished booking); tapping it grows the sheet out again. The sheet stays
// mounted (only hidden by CSS, see styles/interactions.css), so what was typed is kept. Wide screens show neither.
// The genie: the sheet pours into the round New Booking button and comes back out of it. GSAP drives it (loaded only when needed): one timeline
// of transform and opacity (all on the compositor), started after the form has mounted so a heavy first render cannot stutter it.
export const preloadGenie = () => import('gsap');
let gsapReady = null;
const getGsap = () => (gsapReady ??= import('gsap').then((m) => m.gsap || m.default));
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// dir 'out': the sheet pours into the button. dir 'in': it comes back out after a short delay. The origin is the button's centre.
async function playGenie(panel, lamp, dir, done) {
  if (!panel) return done?.();
  if (reducedMotion() || !lamp) {
    panel.style.opacity = '';
    return done?.();
  }
  const gsap = await getGsap();
  gsap.killTweensOf(panel);
  gsap.set(panel, { clearProps: 'transform' }); // a sheet that was poured into the button is still shrunk: measure it at full size
  const p = panel.getBoundingClientRect();
  const l = lamp.getBoundingClientRect();
  gsap.set(panel, { transformOrigin: `${l.left + l.width / 2 - p.left}px ${l.top + l.height / 2 - p.top}px`, force3D: true });
  const tl = gsap.timeline({ onComplete: () => { if (dir === 'in') gsap.set(panel, { clearProps: 'transform,opacity,transformOrigin,willChange' }); done?.(); } }); // going in, it stays shrunk and clear until React hides it, so it never flashes back to full size
  // One continuous motion, not stages: width, height, lean and fade run side by side with their own eases, so nothing stops and restarts.
  // Height leads and width follows, which is what gives the pinched, pouring shape of a genie.
  if (dir === 'out') {
    tl.to(panel, { scaleY: 0.05, duration: 0.26, ease: 'power3.in' }, 0)
      .to(panel, { scaleX: 0.03, duration: 0.22, ease: 'power2.in' }, 0)
      .to(panel, { skewX: -8, duration: 0.26, ease: 'power1.in' }, 0)
      .to(panel, { opacity: 0, duration: 0.1, ease: 'none' }, 0.16);
  } else {
    gsap.set(panel, { scaleX: 0.03, scaleY: 0.05, skewX: 9, opacity: 0 });
    tl.to(panel, { opacity: 1, duration: 0.08, ease: 'none' }, 0.02)
      .to(panel, { scaleY: 1, duration: 0.3, ease: 'power3.out' }, 0.02)
      .to(panel, { scaleX: 1, duration: 0.34, ease: 'power2.out' }, 0.02)
      .to(panel, { skewX: 0, duration: 0.3, ease: 'power2.out' }, 0.02);
  }
}
const phoneish = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 500px)').matches;
const sideBySide = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

// Card zoom: the row that was tapped grows into the sheet, and the sheet shrinks back into it, with the View Transitions API.
// Only phones (a side panel does not grow out of a row), only where the browser has it, never with reduced motion. Anywhere else the update
// just runs and the sheet's own slide plays. The name "zoom" is on one element at a time: the row only while opening, the panel only while closing.
let pendingRow = null; // the row that just opened a sheet, handed to that sheet when it mounts
const canZoom = () =>
  typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !sideBySide() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// from: the element on screen now. to: a function that finds the element on screen after the update.
const zoomRun = (from, to, update) => {
  const root = document.documentElement;
  let target = null;
  root.dataset.zoom = '1'; // switches off the sheet's own slide and sets the transition speed (styles/interactions.css)
  from.style.viewTransitionName = 'zoom';
  const vt = document.startViewTransition(() => {
    from.style.viewTransitionName = '';
    flushSync(update);
    target = to();
    if (target) target.style.viewTransitionName = 'zoom';
  });
  const done = () => {
    delete root.dataset.zoom;
    from.style.viewTransitionName = '';
    if (target) target.style.viewTransitionName = '';
    pendingRow = null;
  };
  vt.finished.then(done, done);
};
export function zoomFrom(row, update) {
  if (!row || !row.isConnected || !canZoom()) return update();
  pendingRow = row;
  zoomRun(row, () => document.querySelector('[data-sheet-panel]'), update);
}
function zoomBack(row, panel, update) {
  if (!row?.isConnected || !panel || !canZoom()) return false;
  zoomRun(panel, () => row, update);
  return true;
}

export default function Sheet({ title, onClose: closeNow, children, footer, actions, locked = false, wide = false, modeless = false, dockable = false, leaving: leavingProp }) {
  const [ownLeaving, ownClose] = useLeave(closeNow);
  const leaving = leavingProp ?? ownLeaving;
  const [docked, setDocked] = useState(false);
  const [docking, setDocking] = useState(false); // shrinking toward the round button
  const [restoring, setRestoring] = useState(false); // growing back out of it
  const [opening, setOpening] = useState(() => dockable && phoneish()); // still growing out of the round button for the first time
  const [moved, setMoved] = useState(false); // has been docked once: its opening slide must not replay
  const [enter, setEnter] = useState(() => (dockable && phoneish() ? 1 : 0)); // counts the times the sheet has to come out of the button
  const dockBtn = useRef(null);
  const panelRef = useRef(null);
  const zoomRow = useRef(null);
  // Read during the render, before the effect below clears pendingRow: a sheet that opened by zoom skips its own slide and scrim fade for good, so they do not replay when the transition ends.
  const [zoomed] = useState(() => pendingRow != null);
  useEffect(() => {
    if (pendingRow) {
      zoomRow.current = pendingRow;
      pendingRow = null;
    }
  }, []);
  const zoomClose = useCallback(() => {
    if (!zoomBack(zoomRow.current, panelRef.current, closeNow)) ownClose();
  }, [closeNow, ownClose]);
  const onClose = leavingProp === undefined ? zoomClose : closeNow;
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

  // Coming out of the round button (opening, or restoring): hide the panel before the first paint, wait two frames so the form has mounted, then play.
  useLayoutEffect(() => {
    if (!enter) return undefined;
    const panel = panelRef.current;
    if (!panel) return undefined;
    panel.style.opacity = '0';
    let dead = false;
    let f2 = 0;
    const f1 = requestAnimationFrame(() => {
      f2 = requestAnimationFrame(() => {
        if (dead) return;
        playGenie(panel, dockBtn.current, 'in', () => {
          setOpening(false);
          setRestoring(false);
        });
      });
    });
    return () => {
      dead = true;
      cancelAnimationFrame(f1);
      cancelAnimationFrame(f2);
    };
  }, [enter]);
  useEffect(() => () => {
    const panel = panelRef.current;
    if (panel) getGsap().then((g) => g.killTweensOf(panel));
  }, []);
  const dock = (on) => {
    setMoved(true);
    if (on) {
      setDocking(true);
      playGenie(panelRef.current, dockBtn.current, 'out', () => {
        setDocking(false);
        setDocked(true);
        requestAnimationFrame(() => dockBtn.current?.focus({ preventScroll: true }));
      });
    } else {
      setDocked(false);
      setRestoring(true);
      setEnter((n) => n + 1);
      requestAnimationFrame(() => root.current?.focus({ preventScroll: true }));
    }
  };
  // The panel's own animation: the usual slide up (GSAP takes over for a new booking on a phone).
  const fromFab = dockable && phoneish();
  const panelAnim = leaving ? 'animate-sheet-out' : zoomed || moved || fromFab ? '' : 'animate-sheet';
  const lampOn = docked || docking || opening || restoring; // the round button is on view while the sheet is on its way to or from it
  const scrimAnim = leaving || docking ? 'animate-fade-out' : restoring ? 'animate-fade' : zoomed || moved ? '' : 'animate-fade';

  const node = (
    <div ref={root} tabIndex={-1} onKeyDown={keepFocus} data-sheet-root data-docked={docked ? '' : undefined} className={`fixed inset-0 z-40 flex items-end outline-none md:justify-end short:justify-center short:pl-[env(safe-area-inset-left)] short:pr-[env(safe-area-inset-right)] ${modeless ? 'md:pointer-events-none' : ''}`} role="dialog" aria-modal={!modeless && !docked} aria-label={title}>
      <button type="button" aria-label="Close" tabIndex={-1} className={`absolute inset-0 bg-[rgb(var(--shadow-rgb)/0.35)] ${modeless ? 'md:hidden' : ''} ${scrimAnim}`} data-sheet-scrim onClick={locked ? undefined : onClose} />
      <div ref={panelRef} data-sheet-panel className={`${panelAnim} relative flex max-h-[92dvh] w-full flex-col rounded-t-lg bg-surface shadow-lg md:h-full md:max-h-none ${modeless ? 'md:pointer-events-auto md:border-l md:border-line' : ''} ${wide ? 'md:max-w-2xl' : 'md:max-w-md'} md:rounded-none md:border-l md:border-line short:h-auto short:max-h-[96dvh] short:max-w-3xl short:rounded-t-lg`}>
        <div className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="t-title min-w-0 truncate">{title}</h2>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            {dockable && (
              <button type="button" className="btn btn-icon" data-sheet-dock-btn onClick={() => dock(true)} aria-label="Hide booking form" title="Hide booking form">
                <CaretDown size={20} weight="bold" />
              </button>
            )}
            <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Close">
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
          className={`btn btn-primary ${docked ? 'animate-pop' : ''} fixed right-4 z-40 size-14 min-w-0 p-0 shadow-lg transition-opacity duration-200 bottom-[calc(var(--spacing-bar)+var(--app-bottom)+1rem)] short:bottom-[calc(var(--app-bottom)+1rem)] ${lampOn ? '' : 'pointer-events-none opacity-0'}`}
        >
          <Plus size={24} weight="bold" aria-hidden="true" />
          <span aria-hidden="true" className={`absolute -right-1 -top-1 ${docked || docking ? 'grid' : 'hidden'} size-6 place-items-center rounded-full bg-ink text-xs font-semibold leading-none text-canvas ring-2 ring-canvas`}>1</span>
        </button>
      )}
    </div>
  );
  const tree = node;
  // On the body, outside the page's own stacking: the sheet (and its scrim) then covers the bottom tab bar too.
  return typeof document === 'undefined' ? tree : createPortal(tree, document.body);
}

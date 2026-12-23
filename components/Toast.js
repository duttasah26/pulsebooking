import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { WarningCircle, X } from '@phosphor-icons/react';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

const SHOW_FOR = 8000; // a message stays this long, or until it is cleared with its X

// show({ message, actionLabel?, onAction?, duration?, important? })
//
// The screen already shows what you did (a hold appears, a booking changes colour), so plain confirmations like "Hold placed"
// are NOT shown. What is shown, in one small bar at the bottom centre (clear of the right-hand panel's buttons):
//   - problems (a call with no duration and no action, which is how every error is sent),
//   - messages marked important: the ones that explain why nothing happened ("Room 104 is already booked on those dates"), and
//   - messages with an Undo (an actionLabel), EXCEPT where Undo is already on screen: the calendar page with its tool pane (a wide
//     screen, or a phone held sideways), which also has Ctrl+Z. On every other page, and on an upright phone (which has no tool
//     pane), the Undo message is the only way back, so it is shown.
// From tablets up the width comes from the window (100vw), so the gaps match even where the page keeps room for a scrollbar.
// A message can be flicked away sideways with a finger. One with an Undo has a line along its foot that runs out with the time left.
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const { pathname } = useRouter();
  const path = useRef(pathname);
  path.current = pathname;
  const stamp = useRef(0);
  const timer = useRef();
  const area = useRef(null);

  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setToast(null);
  }, []);
  const show = useCallback((next) => {
    const undoOnScreen = path.current === '/' && typeof window !== 'undefined' && (window.matchMedia('(min-width: 1024px)').matches || window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches);
    const worthShowing = next.important || (next.actionLabel ? !undoOnScreen : next.duration === undefined);
    if (!worthShowing) return;
    stamp.current += 1;
    clearTimeout(timer.current);
    setToast({ ...next, id: stamp.current });
    timer.current = setTimeout(() => setToast(null), SHOW_FOR);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Over an open sheet the message sits 8px above that sheet's pinned buttons, measured, so it never covers one. The buttons can move
  // while the message is up (the sheet slides, a form opens), so their place is read each frame for as long as it is shown.
  const showing = Boolean(toast);
  useEffect(() => {
    const el = area.current;
    if (!showing || !el) return undefined;
    let frame;
    const place = () => {
      const mine = el.getBoundingClientRect();
      let top = Infinity;
      for (const foot of document.querySelectorAll('[data-sheet-root]:not([data-docked]) [data-sheet-panel] :is(.sticky.bottom-0, [data-sheet-foot]), [data-toast-avoid]')) {
        const r = foot.getBoundingClientRect();
        if (r.height && r.top < window.innerHeight && r.right > mine.left && r.left < mine.right) top = Math.min(top, r.top);
      }
      const bottom = top === Infinity ? '' : `${Math.round(window.innerHeight - top + 8)}px`;
      if (el.style.bottom !== bottom) el.style.bottom = bottom;
      frame = requestAnimationFrame(place);
    };
    place();
    return () => {
      cancelAnimationFrame(frame);
      el.style.bottom = '';
    };
  }, [showing]);

  // Flick away: the pill follows the finger sideways; past 80px, or thrown, it goes, otherwise it springs back.
  const swipe = useRef(null);
  const down = (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    swipe.current = { from: e.clientX, x: e.clientX, t: e.timeStamp, speed: 0 };
  };
  const move = (e) => {
    const s = swipe.current;
    if (!s) return;
    s.speed = (e.clientX - s.x) / Math.max(1, e.timeStamp - s.t);
    s.x = e.clientX;
    s.t = e.timeStamp;
    const dx = e.clientX - s.from;
    e.currentTarget.style.transition = 'none';
    e.currentTarget.style.translate = `${dx}px 0`;
    e.currentTarget.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 240));
  };
  const up = (e) => {
    const s = swipe.current;
    if (!s) return;
    swipe.current = null;
    const el = e.currentTarget;
    const dx = s.x - s.from;
    el.style.transition = 'translate var(--dur-base) var(--ease-out), opacity var(--dur-base) var(--ease-out)';
    if (e.type === 'pointerup' && (Math.abs(dx) > 80 || (Math.abs(dx) > 24 && Math.abs(s.speed) > 0.5))) {
      el.style.translate = `${Math.sign(dx) * 110}vw 0`;
      el.style.opacity = '0';
      const id = toast.id;
      setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 200);
    } else {
      el.style.translate = el.style.opacity = '';
    }
  };
  // The time left to undo, as a line that runs out.
  const drain = useCallback((el) => {
    el?.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: SHOW_FOR, fill: 'forwards' });
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div ref={area} role="status" aria-live="polite" className="pointer-events-none fixed bottom-[calc(var(--tabbar)+var(--app-bottom)+1.5rem)] left-4 right-4 z-50 flex justify-center md:bottom-4 md:right-auto md:w-[calc(100vw-2rem)] lg:left-24 lg:w-[calc(100vw-32rem)] xl:left-[26rem] xl:w-[calc(100vw-52rem)]">
        {toast && (
          <div key={toast.id} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="pointer-events-auto relative flex min-h-12 w-full max-w-full touch-none items-center gap-3 overflow-hidden rounded-lg bg-bar py-2 pl-4 pr-2 text-[0.9375rem] text-on-ink shadow-lg animate-fade md:w-auto md:min-w-80">
            {toast.actionLabel && <span ref={drain} aria-hidden="true" data-toast-time className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-on-ink-ok motion-reduce:hidden" />}
            {!toast.actionLabel && <WarningCircle size={20} weight="fill" aria-hidden="true" className="shrink-0 text-on-ink-warn" />}
            <span className="min-w-0 flex-1 animate-bar-in">{toast.message}</span>
            {toast.actionLabel && (
              <button type="button" className="btn btn-sm btn-inverse btn-quiet shrink-0 font-semibold text-on-ink-ok" onClick={() => { toast.onAction?.(); clear(); }}>
                {toast.actionLabel}
              </button>
            )}
            <button type="button" className="btn btn-sm btn-icon btn-inverse btn-quiet shrink-0" onClick={clear} aria-label="Clear message">
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

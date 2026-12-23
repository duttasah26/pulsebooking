import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Check, Clock, Info, Trash, WarningCircle, X } from '@phosphor-icons/react';

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

const SHOW_FOR = 8000; // a message stays this long, or until it is cleared with its X

// Each kind of message has its own pale fill, edge and dark colour (icon, Undo, X, time line); the words are always ink. Set where the
// message is made, never guessed from its words. [light, dark] pairs, opaque in both themes; --tone-light is 100% in light, 0% in dark.
const themed = (light, dark) => `color-mix(in srgb, ${light} var(--tone-light, 100%), ${dark})`;
const tone = (icon, fill, fg, edge) => ({ icon, fill: themed(...fill), fg: themed(...fg), edge: themed(...edge) });
const TONES = {
  done: tone(Check, ['#dff0e6', '#1c3a2e'], ['#1d6b50', '#7bd6b0'], ['#9cc9b3', '#35664f']),
  hold: tone(Clock, ['#f9ebb8', '#40351a'], ['#7a4e05', '#f5d98a'], ['#d9b04a', '#7a6428']),
  info: tone(Info, ['#ffffff', '#2a2622'], ['#5f5751', '#c9c1b6'], ['#d5d2c8', '#4a443d']),
  problem: tone(WarningCircle, ['#fbe3e0', '#46211d'], ['#a3271c', '#ffb0a6'], ['#e3a59e', '#7d3c35']),
};

// show({ message, actionLabel?, onAction?, duration?, important?, tone?, removal? })
//   tone: 'done' (saved, confirmed, added, restored) | 'hold' | 'info' (deleted, cancelled, reminders) | 'problem' (errors, refused)
//         left out: a message with no action and no duration is a problem, anything else is info.   removal: info with a bin.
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
    setToast({ ...next, tone: next.tone ?? (next.actionLabel || next.duration !== undefined ? 'info' : 'problem'), id: stamp.current });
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
        // One scrolled up near the top of the screen is left alone: there would be no room for the message above it.
        if (r.height && r.top > mine.height + 16 && r.top < window.innerHeight && r.right > mine.left && r.left < mine.right) top = Math.min(top, r.top);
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

  const look = toast && (TONES[toast.tone] ?? TONES.info);
  const Icon = toast?.removal ? Trash : look?.icon;
  const bar = toast && (
    <div key={toast.id} data-toast={toast.tone} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ backgroundColor: look.fill, borderColor: look.edge }} className="pointer-events-auto relative flex min-h-12 w-full max-w-full touch-none items-center gap-3 overflow-hidden rounded-lg border py-1 pl-4 pr-1 text-base text-ink shadow-lg animate-fade md:w-auto md:min-w-80">
      {toast.actionLabel && toast.tone !== 'problem' && <span ref={drain} aria-hidden="true" data-toast-time className="absolute inset-x-0 bottom-0 h-0.5 origin-left motion-reduce:hidden" style={{ backgroundColor: look.fg }} />}
      <Icon size={20} weight="bold" aria-hidden="true" className="shrink-0" style={{ color: look.fg }} />
      <span className="min-w-0 flex-1 py-1 animate-bar-in">{toast.message}</span>
      {toast.actionLabel && (
        <button type="button" className="btn btn-quiet min-h-11 shrink-0 px-3 font-semibold" style={{ color: look.fg }} onClick={() => { toast.onAction?.(); clear(); }}>
          {toast.actionLabel}
        </button>
      )}
      <button type="button" className="btn btn-icon btn-quiet min-h-11 min-w-11 shrink-0" style={{ color: look.fg }} onClick={clear} aria-label="Clear message">
        <X size={16} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div ref={area} className="pointer-events-none fixed bottom-[calc(var(--tabbar)+var(--app-bottom)+1.5rem)] left-4 right-4 z-50 grid md:bottom-4 md:right-auto md:w-[calc(100vw-2rem)] lg:left-24 lg:w-[calc(100vw-32rem)] xl:left-[26rem] xl:w-[calc(100vw-52rem)]">
        {/* Two live places in one spot: a problem is announced at once, everything else when there is a pause. */}
        <div role="status" aria-live="polite" className="flex min-w-0 justify-center [grid-area:1/1]">{toast && toast.tone !== 'problem' && bar}</div>
        <div role="alert" className="flex min-w-0 justify-center [grid-area:1/1]">{toast?.tone === 'problem' && bar}</div>
      </div>
    </ToastContext.Provider>
  );
}

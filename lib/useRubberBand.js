import { useEffect } from 'react';

// Past an end, the content follows the finger with growing resistance and springs back on release, as in a native app.
//   useRubberBand(ref, { axis: 'y', target, max })
//   ref:    the element touched. If it scrolls itself (overflow auto or scroll) its ends are the ends; otherwise the page's are.
//   axis:   'x', 'y' or 'both'; null turns it off.
//   target: the element (or ref) that moves; the touched element unless given. Give a scroller's content here, so its box stays put.
//   max:    the give gets close to this many pixels but never reaches it.
// It begins only after 10px, so a tap never moves what it is aimed at. Listeners are passive (scrolling stays native). Off with reduced
// motion. Touches that begin in a field, under [data-no-rubber], on two fingers, in a dialog (for the page) or in a nested scroller
// that can still scroll that way are left alone. The transform is taken off again afterwards, so fixed and sticky children are as before.
const START = 10;
const scrolls = (el, axis) => {
  const style = getComputedStyle(el);
  const flow = axis === 'x' ? style.overflowX : style.overflowY;
  return /auto|scroll/.test(flow) && (axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight) > 1;
};
// sign: the way the finger goes (1: down or right, which scrolls toward the start).
const canScroll = (el, axis, sign) => {
  const at = axis === 'x' ? el.scrollLeft : el.scrollTop;
  const room = axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
  return sign > 0 ? at > 0 : at < room - 1;
};

export function useRubberBand(ref, { axis = 'y', target, max = 96 } = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !axis) return undefined;
    const axes = axis === 'both' ? ['x', 'y'] : [axis];
    const own = /auto|scroll/.test(`${getComputedStyle(el).overflowX} ${getComputedStyle(el).overflowY}`);
    const scroller = own ? el : document.scrollingElement;
    const moved = () => (target && 'current' in target ? target.current : target) ?? el;
    // Without this iPhones add their own stretch on top.
    const quiet = axes.map((a) => {
      const prop = a === 'x' ? 'overscrollBehaviorX' : 'overscrollBehaviorY';
      const was = scroller.style[prop];
      scroller.style[prop] = 'none';
      return [prop, was];
    });

    let touch = null; // the finger being followed
    let shifted = null; // the element carrying a transform now
    let timer = 0;
    const clear = () => {
      clearTimeout(timer);
      if (!shifted) return;
      shifted.style.transform = shifted.style.transition = shifted.style.willChange = '';
      shifted = null;
    };
    const release = () => {
      touch = null;
      if (!shifted) return;
      shifted.style.transition = 'transform var(--dur-slow) var(--ease-out)';
      shifted.style.transform = 'translate3d(0, 0, 0)';
      clearTimeout(timer);
      timer = setTimeout(clear, 320); // a little past --dur-slow
    };
    const start = (e) => {
      if (e.touches.length > 1) return release(); // a pinch
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (e.target.closest(`input, textarea, select, [contenteditable="true"], [data-no-rubber]${own ? '' : ', [role="dialog"]'}`)) return;
      const { clientX: x, clientY: y } = e.touches[0];
      clear();
      touch = { x, y, from: e.target, started: false, ends: {}, blocked: {} };
    };
    const move = (e) => {
      if (!touch) return;
      if (e.touches.length > 1) return release();
      const now = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const d = { x: now.x - touch.x, y: now.y - touch.y };
      if (!touch.started) {
        if (Math.hypot(d.x, d.y) <= START) return;
        // One axis: a swipe mostly the other way belongs to something else.
        if (axis !== 'both' && Math.abs(d[axis]) < Math.abs(d[axis === 'x' ? 'y' : 'x'])) { touch = null; return; }
        touch.started = true;
        for (const a of axes) {
          for (let n = touch.from; n && n !== scroller && n !== el; n = n.parentElement) {
            if (scrolls(n, a) && canScroll(n, a, Math.sign(d[a]))) { touch.blocked[a] = true; break; }
          }
        }
      }
      const offset = { x: 0, y: 0 };
      for (const a of axes) {
        if (touch.blocked[a]) continue;
        // end: the way the finger was going when the content ran out, and where it was then.
        let end = touch.ends[a];
        const sign = end?.sign ?? Math.sign(d[a]);
        if (!sign || canScroll(scroller, a, sign)) { touch.ends[a] = null; continue; }
        // Already at the end when the drag began: measure from the 10px threshold, so it does not jump.
        end ??= touch.ends[a] = { sign, at: Math.abs(d[a]) <= START * 3 ? touch[a] + sign * START : now[a] };
        const past = (now[a] - end.at) * sign;
        if (past <= 0) { touch.ends[a] = null; continue; }
        offset[a] = (sign * max * past) / (past + 100);
      }
      if (!offset.x && !offset.y) return clear();
      shifted = moved();
      shifted.style.transition = 'none';
      shifted.style.willChange = 'transform';
      shifted.style.transform = `translate3d(${offset.x}px, ${offset.y}px, 0)`;
    };

    const passive = { passive: true };
    el.addEventListener('touchstart', start, passive);
    el.addEventListener('touchmove', move, passive);
    el.addEventListener('touchend', release, passive);
    el.addEventListener('touchcancel', release, passive);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', release);
      el.removeEventListener('touchcancel', release);
      clear();
      quiet.forEach(([prop, was]) => { scroller.style[prop] = was; });
    };
  }, [ref, axis, target, max]);
}

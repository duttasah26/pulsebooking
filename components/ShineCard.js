import { useEffect, useRef } from 'react';

// A card that answers the pointer: it leans toward it (5 degrees at the corners), lifts 2px over a soft shadow that shifts the other way,
// and one plain light follows the pointer across it. It depends on where the pointer is, not on a timer, so holding still holds it still.
// A finger works too: while it rests on or slides over the card the light follows, with a lean of 2 degrees at most, and it eases back when lifted.
// Touch is only listened to (React's touch listeners are passive), so scrolling and taps are never held up. No lean while a control inside the
// card is pressed, so it does not move under the finger. All drawing is CSS (styles/shine.css), which draws nothing under "reduce motion";
// this only writes the pointer's place into CSS variables, once a frame, with no React renders.
//   tilt: 0 keeps the card flat and unlit (a placeholder)    as: the element to draw (a section by default)
const LEAN = 5;

export default function ShineCard({ as: Tag = 'section', tilt = true, className = '', children, ...rest }) {
  const ref = useRef(null);
  const frame = useRef(0);
  const next = useRef(null);
  const box = useRef(null); // where the card lies when flat, measured as the pointer arrives
  const watch = useRef(null);

  const paint = () => {
    frame.current = 0;
    const el = ref.current;
    if (!el || !next.current) return;
    const { x: px, y: py, max } = next.current;
    const r = (box.current ??= el.getBoundingClientRect());
    const x = Math.min(1, Math.max(0, (px - r.left) / Math.max(r.width, 1)));
    const y = Math.min(1, Math.max(0, (py - r.top) / Math.max(r.height, 1)));
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    // Pushing the pointer right lifts the right edge away, so the card leans into the cursor.
    el.style.setProperty('--rx', `${((0.5 - y) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * 2 * max).toFixed(2)}deg`);
    el.style.setProperty('--sx', `${((0.5 - x) * 16).toFixed(1)}px`);
    el.style.setProperty('--sy', `${(8 + (0.5 - y) * 12).toFixed(1)}px`);
  };
  const follow = (point, max, kind, target) => {
    const el = ref.current;
    if (!el || !tilt) return;
    const control = target.closest?.('a, button, textarea');
    const onControl = kind === 'touch' && control && control !== el && el.contains(control);
    unwatch();
    if (kind === 'touch') box.current = null; // a finger may be scrolling the page under itself
    next.current = { x: point.clientX, y: point.clientY, max: onControl ? 0 : max };
    el.dataset.hover = kind;
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  };
  const unwatch = () => {
    if (watch.current) window.removeEventListener('pointermove', watch.current);
    watch.current = null;
  };
  const leave = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    next.current = null;
    box.current = null;
    unwatch();
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    delete el.dataset.hover;
  };
  useEffect(() => () => { cancelAnimationFrame(frame.current); unwatch(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!tilt) leave(); }, [tilt]); // eslint-disable-line react-hooks/exhaustive-deps

  const mouse = (e) => e.pointerType !== 'touch' && follow(e, LEAN, 'mouse', e.target);
  const finger = (e) => follow(e.touches[0], 2, 'touch', e.target);
  // The lean draws a corner in from under the pointer, so "left the card" is judged by where the card lies flat, or it would flicker at the edges.
  const lift = (e) => {
    if (e.pointerType === 'touch') return; // a finger's pointer is cancelled once the page scrolls; its touch events carry on
    const r = box.current;
    const inside = (p) => r && p.clientX > r.left && p.clientX < r.right && p.clientY > r.top && p.clientY < r.bottom;
    if (e.type !== 'pointerleave' || !inside(e)) return leave();
    unwatch();
    watch.current = (p) => { if (!inside(p) && !ref.current?.contains(p.target)) leave(); };
    window.addEventListener('pointermove', watch.current);
  };

  return (
    <Tag ref={ref} onPointerMove={mouse} onPointerLeave={lift} onPointerCancel={lift} onTouchStart={finger} onTouchMove={finger} onTouchEnd={leave} onTouchCancel={leave} className={`shine-card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

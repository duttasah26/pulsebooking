import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

// The app's movement, kept to the design language: a short rise and fade, nothing that bounces, loops or shakes.
// MotionConfig in _app turns movement off for people who asked for reduced motion (fades stay).
const EASE = [0.32, 0.72, 0, 1]; // --ease-out in globals.css
const EASE_IN_OUT = [0.77, 0, 0.175, 1]; // --ease-in-out: for what stays on screen while it moves

// Content that is swapped for other content (a tab's panel): the old one fades out, the new one rises in.
export function Swap({ id, children, className }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={id} className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: EASE }}>
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// One row of a list, arriving a little after the one before it (only the first dozen are staggered, so a long list is not slow).
export function Row({ index = 0, children, ...rest }) {
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE, delay: Math.min(index, 12) * 0.025 }} {...rest}>
      {children}
    </motion.li>
  );
}

// A heading whose words change as you step through time (October 2026 to November 2026): the new words arrive from the side you moved
// toward, so the direction is felt as well as read. The old words go at once: two headings crossing over each other read as a smudge.
// dir is 1 (later) or -1 (earlier); `id` says when the words are new. Plain CSS, so the heading never waits for the motion library.
export function TitleSlide({ id, dir = 1, children }) {
  const [first] = useState(id);
  const [moved, setMoved] = useState(false);
  if (!moved && id !== first) setMoved(true);
  return (
    <span key={id} className="inline-block whitespace-nowrap" ref={(el) => { if (el && moved && !el.dataset.in) { el.dataset.in = '1'; slideIn(el, dir * 12); } }}>
      {children}
    </span>
  );
}

// Content arriving from the side it sits on (the next view, the next heading). Transform and opacity only; a fade with reduced motion.
export function slideIn(el, x) {
  if (!el?.animate) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.animate(still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
}

// The raised white segment of a segmented control, sliding to the chosen item (shared layout animation). Put it first inside the
// chosen item; `id` keeps one control's segment apart from another's.
export function SegPill({ id }) {
  return (
    <motion.span
      layoutId={id}
      aria-hidden="true"
      className="absolute inset-0 rounded-md bg-surface"
      style={{ boxShadow: '0 1px 2px rgb(var(--ink-rgb) / 0.14), 0 0 0 0.5px rgb(var(--ink-rgb) / 0.1)' }}
      transition={{ type: 'tween', duration: 0.25, ease: EASE_IN_OUT }}
    />
  );
}

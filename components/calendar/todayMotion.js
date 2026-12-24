// Today's date stamped in once, wherever it is drawn on the calendar (each such block carries data-today-stamp). Also used for a
// booking bar that was just saved. Reduced motion: a plain fade.
export function stampIn(el) {
  if (!el?.animate) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.animate(
    still ? [{ opacity: 0.3 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(1.25)' }, { opacity: 1, transform: 'none' }],
    { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
  );
}

export const stampToday = () => document.querySelectorAll('[data-today-stamp]').forEach(stampIn);

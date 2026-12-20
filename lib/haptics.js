// Tiny haptics for real moments only (a switch, a finished save, a hold placed or confirmed). Never for ordinary taps, scroll or typing.
// Wraps navigator.vibrate: it is feature-checked, silent when the person asks for reduced motion, and a no-op on the server.
// Note: iOS Safari ignores vibrate entirely, so on iPhones these do nothing. Android Chrome and Firefox honour them.
const buzz = (pattern) => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // some browsers throw when vibrate is blocked by policy: nothing to do
  }
};

export const tick = () => buzz(8); // selection: a switch changed
export const tap = () => buzz(12); // light impact
export const success = () => buzz([10, 40, 18]); // something finished

// Follow a pointer drag from pointerdown to release, at most once per frame. A mouse can report many times a frame, and
// answering each one is work nobody sees. The last position is always used, and `onEnd` runs once, however the drag ends.
export function dragFrames(onMove, onEnd) {
  let frame = 0;
  let last = null;
  const flush = () => {
    frame = 0;
    const e = last;
    last = null;
    if (e) onMove(e);
  };
  const move = (e) => {
    last = e;
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const end = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('blur', end);
    cancelAnimationFrame(frame);
    flush();
    onEnd?.();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);
}

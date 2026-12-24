import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import DrawCheck from './DrawCheck';

// A word that rolls: the old one goes up and out as the new one comes in from below (.word-in and .word-out, styles/globals.css).
// Gives [key, word, class] for each face to draw in one grid cell. The sign-in button uses it too.
export function useRoll(value) {
  const [roll, setRoll] = useState({ now: value, was: null, n: 0 });
  if (value !== roll.now) setRoll({ now: value, was: roll.now, n: roll.n + 1 });
  // The word on its way out is kept under the same key, so it is the same element leaving (and a tick is not drawn again).
  return [roll.was && [roll.n - 1, roll.was, 'word-out'], [roll.n, roll.now, roll.n ? 'word-in' : '']].filter(Boolean);
}

// The one save button. With nothing changed it is off. It never changes size or place: its word rolls (Save, Saving, Saved; .word-in and
// .word-out in styles/globals.css, 200 and 150ms) and Saved draws its tick once (250ms) beside the word, the two centred as one.
// Saying when: `state` is what is true now; the button decides what is worth showing.
export const WORD_AFTER = 300; // a save quicker than this goes straight to Saved
export const WORD_MIN = 500; // once Saving shows, it stays at least this long
export const HOLD_SAVED = 900; // Saved is read, then onDone

//   state: 'idle' | 'saving' | 'saved'    words: { idle, saving, saved }
//   icon: a Phosphor icon before the resting word (the tick on Confirm Booking, the clock on Place Hold)
//   changed: false turns it off (grey, words still readable); forms that create something leave it out
//   onDone(): Saved has been read, so the field or form may close
//   colour: the fill while it is on (btn-primary, btn-hold); className: size and layout, kept when it is off; type and form for submits
export default function SaveButton({ state = 'idle', words, icon: Icon, changed = true, disabled, onDone, colour = 'btn-primary', className = '', type = 'button', onClick, ...rest }) {
  const off = state === 'idle' && (!changed || disabled);
  const [shown, setShown] = useState(state);
  const spoke = useRef(0); // when Saving appeared
  useEffect(() => {
    if (state === 'saving') {
      const t = setTimeout(() => { spoke.current = Date.now(); setShown('saving'); }, WORD_AFTER);
      return () => clearTimeout(t);
    }
    const wait = spoke.current ? Math.max(0, spoke.current + WORD_MIN - Date.now()) : 0;
    const t = setTimeout(() => { spoke.current = 0; setShown(state); }, wait);
    return () => clearTimeout(t);
  }, [state]);

  // Turning off under the keyboard's focus would drop focus to the top of the page: it goes to the form instead.
  const button = useRef(null);
  useLayoutEffect(() => {
    const el = button.current;
    if (!off || document.activeElement !== el) return;
    const home = el.form ?? el.parentElement;
    home.tabIndex = -1;
    home.style.outline = 'none';
    home.focus({ preventScroll: true });
  }, [off]);

  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (shown !== state || shown !== 'saved') return undefined;
    const t = setTimeout(() => done.current?.(), HOLD_SAVED);
    return () => clearTimeout(t);
  }, [shown, state]);

  const faces = useRoll(shown);

  return (
    <button
      ref={button}
      type={type}
      disabled={off}
      // Off is plain grey with muted words (4.5:1 or better), not a faded button; only the colour changes, in 150ms.
      className={`btn px-3 font-semibold [transition-duration:150ms] active:[transition-duration:150ms] disabled:text-muted disabled:opacity-100 ${off ? '' : colour} ${className}`}
      aria-busy={state === 'saving'}
      aria-disabled={state !== 'idle' || undefined}
      onClick={(e) => {
        if (state !== 'idle') e.preventDefault(); // no second save
        else onClick?.(e);
      }}
      {...rest}
    >
      <span className="grid place-items-center">
        {/* Every word, unseen, holds the room for the widest, so the button keeps its width. */}
        {Object.keys(words).map((s) => (
          <span key={s} aria-hidden="true" className="invisible flex gap-2 [grid-area:1/1]">
            {(s === 'saved' || (s === 'idle' && Icon)) && <span className="w-5" />}
            {words[s]}
          </span>
        ))}
        {faces.map(([key, s, motion]) => (
          <span key={key} aria-hidden="true" className={`flex items-center gap-2 [grid-area:1/1] ${motion}`}>
            {s === 'idle' && Icon && <Icon size={20} weight="bold" />}
            {s === 'saved' && <DrawCheck className="[&_path]:[animation-duration:250ms]" />}
            {words[s]}
          </span>
        ))}
        <span className="sr-only" aria-live="polite">{words[shown]}</span>
      </span>
    </button>
  );
}

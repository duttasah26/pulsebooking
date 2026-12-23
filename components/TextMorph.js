import { useEffect, useId, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';

// A button label whose meaning changes (Sign In, Signing in, Welcome) morphs letter by letter: letters both words share glide to
// their new place, the rest fade through a small blur. Ported from Space UI's TextMorph (no bounce, no clipping). Screen readers
// get the plain word. With reduced motion the two words simply cross-fade.
const time = { duration: 0.25, ease: [0.32, 0.72, 0, 1] };

// Letters only ever glide sideways: if the button itself moves as the word changes (a message appears above it), they go with it.
// At rest that is 'none', never empty: the server drops an empty transform and the page would not match.
const sideways = (_, generated) => generated.replace(/translate3d\(([^,]+), [^,]+,/, 'translate3d($1, 0px,') || 'none';

// Each letter is named by which "n" or "i" it is, so the same one is followed from word to word.
const letters = (text) => {
  const seen = {};
  return Array.from(text, (char) => {
    const low = char.toLowerCase();
    seen[low] = (seen[low] ?? 0) + 1;
    return { key: `${low}-${seen[low]}-${char}`, char: char === ' ' ? '\u00a0' : char };
  });
};

export default function TextMorph({ children }) {
  const id = useId();
  const reduced = useReducedMotion();
  const [still, setStill] = useState(false); // known only in the browser: set after mounting, so it matches the server's page
  useEffect(() => setStill(!!reduced), [reduced]);
  const parts = still ? [{ key: children, char: children }] : letters(children);
  return (
    <span className="relative inline-flex whitespace-pre">
      <span className="sr-only">{children}</span>
      <span aria-hidden="true" className="inline-flex">
        <LayoutGroup id={id}>
          <AnimatePresence initial={false} mode="popLayout">
            {parts.map((p) => (
              <motion.span
                key={p.key}
                layout={still ? false : 'position'}
                layoutDependency={children}
                transformTemplate={sideways}
                initial={{ opacity: 0, filter: still ? 'blur(0px)' : 'blur(4px)' }}
                animate={{ opacity: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, filter: still ? 'blur(0px)' : 'blur(4px)' }}
                transition={time}
                className="inline-block"
              >
                {p.char}
              </motion.span>
            ))}
          </AnimatePresence>
        </LayoutGroup>
      </span>
    </span>
  );
}

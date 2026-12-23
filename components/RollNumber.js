import { useState } from 'react';

// A number that rolls in the direction of its change: up when it grows, down when it shrinks (200ms, see .roll in styles/globals.css).
// Nothing moves on first render; with reduced motion the two numbers only cross-fade. Figures are tabular, so digits do not jitter.
export default function RollNumber({ value, className = '' }) {
  const [state, setState] = useState({ value, prev: null, up: true, n: 0 });
  // Adjusted during render (not in an effect), so the new number never shows for a frame before it starts to roll.
  if (value !== state.value) setState({ value, prev: state.value, up: Number(value) > Number(state.value), n: state.n + 1 });
  const rolling = state.prev !== null;
  const dir = state.up ? 'up' : 'down';
  return (
    <span className={`roll ${className}`}>
      <span key={state.n} className={`inline-block ${rolling ? `roll-in-${dir}` : ''}`}>{state.value}</span>
      {rolling && (
        // The old number leaves on top of the new one; screen readers only get the new one.
        <span key={`old-${state.n}`} aria-hidden="true" className={`roll-old roll-out-${dir}`} onAnimationEnd={() => setState((s) => ({ ...s, prev: null }))}>
          {state.prev}
        </span>
      )}
    </span>
  );
}

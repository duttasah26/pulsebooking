import { useEffect, useRef, useState } from 'react';

// Rows arrive one after another only the first time a page's data lands. `settled` turns true a moment later (and stays true for the
// visit, so coming back does not replay it): the list then switches the arrival animation off for sorting, filtering and searching.
const played = new Set();
export const SETTLED = '[&_.row-in]:animate-none!';
export function useSettled(page, arrived) {
  const [done, setDone] = useState(() => played.has(page));
  useEffect(() => {
    if (!arrived || done) return undefined;
    const timer = setTimeout(() => { played.add(page); setDone(true); }, 600);
    return () => clearTimeout(timer);
  }, [page, arrived, done]);
  return done;
}

// A row changed by someone else (live sync) washes once with the accent tint. Rows are matched by their order on screen:
// `items` is [id, signature] for every row, in the order the .row-in elements appear inside `ref`.
export function useWash(ref, items) {
  const seen = useRef(null);
  const told = useRef(0);
  useEffect(() => {
    const mark = () => { told.current = Date.now(); };
    window.addEventListener('pulse:data-changed', mark);
    return () => window.removeEventListener('pulse:data-changed', mark);
  }, []);
  const all = JSON.stringify(items);
  useEffect(() => {
    const next = new Map(JSON.parse(all));
    const before = seen.current;
    seen.current = next;
    if (!before?.size || Date.now() - told.current > 4000) return;
    const rows = ref.current?.querySelectorAll('li.row-in') ?? [];
    let washed = false;
    [...next].forEach(([id, signature], i) => {
      if (before.get(id) === signature) return;
      washed = true;
      rows[i]?.animate([{ boxShadow: 'inset 0 0 0 100vmax var(--accent-soft)' }, { boxShadow: 'inset 0 0 0 100vmax transparent' }], { duration: 1200, easing: 'ease-out' });
    });
    if (washed) told.current = 0;
  }, [ref, all]);
}

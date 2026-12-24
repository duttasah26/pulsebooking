import { useSyncExternalStore } from 'react';

// Where the calendar is scrolled to: `shift` is the first visible day counted from the start date (the heading follows it), `side` is
// where today is (0 on screen, -1 earlier, 1 later: the Today button shows it). Kept outside React state so that scrolling re-renders
// only what reads it (the toolbar), never the grid with its thousands of cells.
export function createViewStore() {
  let state = { shift: 0, side: 0 };
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      if (Object.keys(patch).every((k) => state[k] === patch[k])) return;
      state = { ...state, ...patch };
      listeners.forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const useViewState = (store, select) => useSyncExternalStore(store.subscribe, () => select(store.get()), () => select({ shift: 0, side: 0 }));

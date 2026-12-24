import { useCallback, useEffect, useRef, useState } from 'react';

// Answers asked for ahead of the page that wants them (the sign-in does this while its doors open). Kept a few seconds only.
const early = new Map();
export function prefetchApi(path) {
  const answer = api(path);
  answer.catch(() => {});
  early.set(path, answer);
  setTimeout(() => early.delete(path), 3000);
}

// The last answer for each path, for this visit only, so coming back to a page shows it at once while it is asked for again.
// Anything written, here or by someone else, empties it: what is remembered is never older than the last change. `epoch` counts
// those moments, so an answer that was already on its way when something changed is not kept.
const memory = new Map();
let epoch = 0;
export function forgetAnswers() {
  memory.clear();
  epoch += 1;
}
function remember(path, data) {
  memory.delete(path);
  memory.set(path, data);
  if (memory.size > 40) memory.delete(memory.keys().next().value);
}

export async function api(path, { method = 'GET', body } = {}) {
  if (method !== 'GET') early.clear();
  else if (early.has(path)) return early.get(path);
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && typeof window !== 'undefined' && window.location.pathname !== '/login') {
    // The session ended (or never started): back to the login screen, and return to this page afterwards.
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
  if (method !== 'GET') forgetAnswers(); // whatever the answer: the server may have written before it failed
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

// GET a path. Keeps the previous data on screen while a new request is loading.
// `loading` is true while data for a NEW path is coming; reload() refreshes quietly (loading stays false,
// refreshing is true) so a screen does not dim or flicker after every save. Pass null to skip the request.
// mutate((data) => data) changes what is on screen before the server has answered; reload() afterwards brings the truth either way.
// fresh: never start from a remembered answer (a form filled from it could save old words over newer ones).
export function useApi(path, { fresh = false } = {}) {
  const [state, setState] = useState(() => {
    const known = path && !fresh ? memory.get(path) : undefined;
    return { data: known ?? null, error: null, loading: Boolean(path) && known === undefined, refreshing: known !== undefined };
  });
  const [tick, setTick] = useState(0);
  const lastPath = useRef(null); // null on purpose: the very first request is a load, not a reload

  useEffect(() => {
    if (!path) {
      setState({ data: null, error: null, loading: false, refreshing: false });
      return;
    }
    const isReload = lastPath.current === path;
    lastPath.current = path;
    let live = true;
    const known = !isReload && !fresh ? memory.get(path) : undefined;
    const asked = epoch;
    // No data yet means a load, not a refresh (in development React runs this effect twice, and the second run would
    // otherwise look like a refresh and show an empty page for a moment).
    setState((s) => (known !== undefined
      ? { data: known, error: null, loading: false, refreshing: true }
      : { ...s, loading: !isReload || s.data === null, refreshing: isReload && s.data !== null, error: null }));
    api(path)
      .then((data) => {
        if (asked === epoch) remember(path, data);
        if (live) setState({ data, error: null, loading: false, refreshing: false });
      })
      .catch((error) => live && setState((s) => ({ ...s, error, loading: false, refreshing: false })));
    return () => {
      live = false;
    };
  }, [path, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const mutate = useCallback((change) => setState((s) => (s.data === null ? s : { ...s, data: change(s.data) })), []);

  // Someone changed the data (components/Live.js noticed): refresh quietly.
  useEffect(() => {
    window.addEventListener('pulse:data-changed', reload);
    return () => window.removeEventListener('pulse:data-changed', reload);
  }, [reload]);

  return { ...state, reload, mutate };
}

export function useDebounced(value, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

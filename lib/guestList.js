import { useCallback, useEffect, useState } from 'react';
import { api } from './useApi';

// The light guest list the guest picker searches, kept in memory for this tab and shared by every picker. Never written to storage:
// it holds phone numbers. Each new picker shows what is kept at once and fetches a fresh copy behind it.
let kept = null; // { guests, more }
let failed = null;
let pending = false;
let again = false; // something changed while a load was on its way
const listeners = new Set();
const tell = () => listeners.forEach((listener) => listener());

function load() {
  if (pending) { again = true; return; }
  pending = true;
  failed = null;
  tell();
  api('/api/guests/light')
    .then((data) => { kept = data; })
    .catch((error) => { failed = error; })
    .finally(() => {
      pending = false;
      tell();
      if (again) { again = false; load(); }
    });
}

export function useGuestList() {
  const [, setTurn] = useState(0);
  useEffect(() => {
    const listener = () => setTurn((n) => n + 1);
    listeners.add(listener);
    load();
    window.addEventListener('pulse:data-changed', load);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('pulse:data-changed', load);
    };
  }, []);
  const reload = useCallback(() => load(), []);
  return { list: kept, error: failed, reload };
}

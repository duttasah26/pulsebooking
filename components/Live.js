import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowCounterClockwise, Bed, WifiSlash, CalendarBlank, CalendarPlus, CheckCircle, Clock, MinusCircle, PencilSimple, Trash, User, Users, X, XCircle } from '@phosphor-icons/react';
import { api, forgetAnswers } from '../lib/useApi';
import { displayName } from '../lib/staff';
import { addDays, fmtShort } from '../lib/dates';
import Count from './Count';
import RoomNumber from './RoomNumber';
import DrawCheck from './DrawCheck';
import { CheckInIcon, CheckOutIcon } from './StayIcons';

// Keeps every open screen current and tells staff what others did, without a socket: it asks /api/changes every few seconds
// while the tab is on screen. When something changed it sends 'pulse:data-changed' (useApi and the settings reload on it).
const EVERY = 5000;
const EVERY_IDLE = 30000; // nobody has touched this screen for IDLE_AFTER
const IDLE_AFTER = 10 * 60 * 1000;
const SEEN = 'pulse.notifications.seen'; // the newest item this device has shown, by history id
const HIDDEN = 'pulse.notifications.hidden'; // cleared on this device: { upTo: every id up to this one, ids: single ones }
const NONE_HIDDEN = { upTo: 0, ids: [] };

// One icon per action, so the kind of change is seen before it is read.
const good = 'bg-accent-soft text-accent-strong';
const gone = 'bg-danger-soft text-danger';
const held = 'bg-hold text-hold-ink';
const plain = 'bg-surface-2 text-ink';
const KINDS = {
  'made a booking': [CalendarPlus, good],
  'confirmed a hold': [CheckCircle, good],
  'restored a booking': [ArrowCounterClockwise, good],
  'deleted a booking': [Trash, gone],
  'cancelled a booking': [XCircle, gone],
  'placed a hold': [Clock, held],
  'removed a hold': [MinusCircle, held],
  'updated a hold': [PencilSimple, held],
  'checked a guest in': [CheckInIcon, plain],
  'checked a guest out': [CheckOutIcon, plain],
  'updated a booking': [PencilSimple, plain],
  name: [User, plain],
  dates: [CalendarBlank, plain],
  room: [Bed, plain],
  guests: [Users, plain],
};

export function NotificationIcon({ kind }) {
  const [Icon, tone] = KINDS[kind] ?? KINDS['updated a booking'];
  return (
    <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-sm ${tone}`}>
      <Icon size={20} weight="bold" />
    </span>
  );
}

const Ctx = createContext({ items: [], unread: 0, arrived: 0, seen: 0, markRead: () => {}, dismiss: () => {}, clearAll: () => {} });
export const useNotifications = () => useContext(Ctx);

export const headline = (n) => `${displayName(n.by)} ${n.verb}`;

// One notification, written the way a stay is written everywhere: room chips in their floor's colour, check-in green,
// check-out red, the moon and person counts. Used by the pop-up and the bell's list. Pressing it opens the booking on the
// calendar (the way the header search does), unless the booking has since been deleted.
export function NotificationBody({ n, children, onOpen }) {
  const router = useRouter();
  const open = () => {
    onOpen?.();
    router.push(`/?view=timeline&date=${addDays(n.open.check_in, -3)}&span=21&open=${n.open.id}`);
  };
  const Box = n.open ? 'button' : 'div';
  return (
    <Box {...(n.open ? { type: 'button', onClick: open } : {})} className="block min-w-0 flex-1 rounded-md text-left text-[0.9375rem]">
      <span className="block text-base font-semibold">{headline(n)}</span>
      <span className="mt-1 flex flex-wrap items-center gap-1">
        {n.rooms.map((room) => <RoomNumber key={room} number={room} />)}
        {n.who && <span className="min-w-0 break-words font-semibold">{n.who}</span>}
      </span>
      {n.check_in && (
        <span className="mt-1 block">
          <span className="font-semibold text-ok-text">{fmtShort(n.check_in)}</span> to <span className="font-semibold text-danger">{fmtShort(n.check_out)}</span>
        </span>
      )}
      <span className="mt-1 flex items-center gap-4 text-muted">
        {n.nights > 0 && <Count kind="nights" n={n.nights} />}
        {n.adults > 0 && (
          <Count kind="guests" n={n.adults + n.children} title={`${n.adults} adult${n.adults === 1 ? '' : 's'}${n.children ? `, ${n.children} child${n.children === 1 ? '' : 'ren'}` : ''}`} />
        )}
        {children}
      </span>
    </Box>
  );
}

export function LiveProvider({ children }) {
  const { pathname } = useRouter();
  const on = pathname !== '/login';
  const [all, setItems] = useState([]);
  const [hidden, setHidden] = useState(NONE_HIDDEN);
  const items = useMemo(() => all.filter((n) => n.id > hidden.upTo && !hidden.ids.includes(n.id)), [all, hidden]);
  const [seen, setSeen] = useState(0);
  const [popup, setPopup] = useState(null);
  const [arrived, setArrived] = useState(0); // goes up only when something new comes in while the app is open (the bell bounces on it)
  const [net, setNet] = useState(''); // '', 'off' (no answer from the server) or 'back' (for a moment, once it answers again)
  const newest = useRef(null); // the newest id already received, so only later ones pop up

  const receive = useCallback((list) => {
    setItems(list);
    const top = list[0]?.id ?? 0;
    if (newest.current === null) {
      let stored = null;
      try {
        stored = localStorage.getItem(SEEN);
      } catch {}
      setSeen(stored === null ? top : Number(stored)); // a new device starts with nothing unread
      if (stored === null) {
        try {
          localStorage.setItem(SEEN, String(top));
        } catch {}
      }
    } else if (top > newest.current) {
      setPopup(list[0]);
      setArrived((n) => n + 1);
    }
    newest.current = Math.max(newest.current ?? 0, top);
  }, []);

  useEffect(() => {
    try {
      setHidden({ ...NONE_HIDDEN, ...JSON.parse(localStorage.getItem(HIDDEN)) });
    } catch {}
  }, []);

  const hide = useCallback((change) => {
    setPopup(null);
    setHidden((before) => {
      const next = change(before);
      try {
        localStorage.setItem(HIDDEN, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  const dismiss = useCallback((id) => hide((h) => ({ upTo: h.upTo, ids: [...h.ids, id].slice(-100) })), [hide]);
  const clearAll = useCallback(() => hide(() => ({ upTo: newest.current ?? 0, ids: [] })), [hide]);

  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    let timer;
    let busy = false;
    let version = '';
    let misses = 0; // two in a row (or the device saying it is offline) before anything is said
    const lost = () => setNet('off');
    let touched = Date.now();
    const tick = async () => {
      clearTimeout(timer);
      if (!live || busy || document.visibilityState !== 'visible') return; // coming back to the tab starts it again
      busy = true;
      try {
        const d = await api(`/api/changes?v=${encodeURIComponent(version)}`);
        if (!live) return;
        misses = 0;
        setNet((s) => (s === 'off' ? 'back' : s));
        if (d.v !== version) {
          if (version) {
            forgetAnswers();
            window.dispatchEvent(new Event('pulse:data-changed'));
          }
          version = d.v;
          receive(d.items ?? []);
        }
      } catch {
        // offline or a server hiccup: the next round tries again
        misses += 1;
        if (live && misses > 1) lost();
      } finally {
        busy = false;
      }
      if (live) timer = setTimeout(tick, Date.now() - touched > IDLE_AFTER ? EVERY_IDLE : EVERY);
    };
    const wake = () => {
      const wasIdle = Date.now() - touched > IDLE_AFTER;
      touched = Date.now();
      if (wasIdle) tick();
    };
    const now = () => tick();
    const INPUT = ['pointerdown', 'pointermove', 'keydown'];
    INPUT.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    document.addEventListener('visibilitychange', now);
    window.addEventListener('focus', now);
    window.addEventListener('online', now);
    window.addEventListener('offline', lost);
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
      INPUT.forEach((name) => window.removeEventListener(name, wake));
      document.removeEventListener('visibilitychange', now);
      window.removeEventListener('focus', now);
      window.removeEventListener('online', now);
      window.removeEventListener('offline', lost);
    };
  }, [on, receive]);

  useEffect(() => {
    if (!popup) return undefined;
    const t = setTimeout(() => setPopup(null), 8000);
    return () => clearTimeout(t);
  }, [popup]);

  useEffect(() => {
    if (net !== 'back') return undefined;
    const t = setTimeout(() => setNet(''), 2000);
    return () => clearTimeout(t);
  }, [net]);

  const markRead = useCallback(() => {
    const top = newest.current ?? 0;
    setSeen(top);
    setPopup(null);
    try {
      localStorage.setItem(SEEN, String(top));
    } catch {}
  }, []);

  const value = useMemo(
    () => ({ items, arrived, seen, unread: items.filter((n) => n.id > seen).length, markRead, dismiss, clearAll }),
    [items, arrived, seen, markRead, dismiss, clearAll],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* Its own card at the top, so it never replaces an Undo message at the bottom. */}
      <div role="status" aria-live="polite" className="pointer-events-none fixed top-[calc(4rem+var(--app-top))] z-50 flex flex-col items-end gap-2 max-md:inset-x-4 md:right-6 md:w-[22rem]">
        {/* Offline or slow: one quiet line, which turns into a drawn check when the connection returns. */}
        {on && net && (
          <p key={net} className="flex animate-fade items-center gap-2 self-center rounded-lg border border-line bg-surface px-3 py-2 text-[0.9375rem] font-medium text-muted shadow-lg">
            {net === 'off' ? <WifiSlash size={16} weight="bold" aria-hidden="true" /> : <DrawCheck size={16} className="text-accent-text" />}
            {net === 'off' ? 'No connection' : 'Back online'}
          </p>
        )}
        {on && popup && (
          <div key={popup.id} className="pointer-events-auto flex w-full animate-fade items-start gap-3 rounded-xl border border-line bg-surface py-3 pl-3 pr-2 text-ink shadow-lg">
            <NotificationIcon kind={popup.kind} />
            <NotificationBody n={popup} onOpen={() => setPopup(null)} />
            <button type="button" className="btn btn-quiet btn-icon shrink-0 text-muted" onClick={() => setPopup(null)} aria-label="Clear notification">
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

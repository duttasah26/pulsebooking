import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, X } from '@phosphor-icons/react';
import RollNumber from './RollNumber';
import { NotificationBody, NotificationIcon, headline, useNotifications } from './Live';

const when = (at) =>
  new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// The header's bell: a count of what others have done since this device last looked, and the list of it.
export default function NotificationBell() {
  const { items, unread, arrived, seen, markRead, dismiss, clearAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const [since, setSince] = useState(0); // what was unread when the list was opened stays marked while it is open
  const box = useRef(null);
  const panel = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => !box.current?.contains(e.target) && !panel.current?.contains(e.target) && setOpen(false);
    const escape = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  // Anything that arrives while the list is open has been seen.
  useEffect(() => {
    if (open && unread) markRead();
  }, [open, unread, markRead]);

  const [bump, setBump] = useState(0); // a new key replays the one bounce
  // Where the header's content ends on the right: the panel lines up with it on a wide screen. A phone has 16px on both sides.
  const [edge, setEdge] = useState(16);
  useEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const bar = box.current?.closest('header')?.firstElementChild;
      // body, not the window: a fixed panel sits inside the room kept for a scrollbar
      if (bar) setEdge(document.body.getBoundingClientRect().right - bar.getBoundingClientRect().right + parseFloat(getComputedStyle(bar).paddingRight));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);
  // One bounce when something new arrives. The count this bell started with is remembered, so opening a page never bounces it.
  const heard = useRef(arrived);
  useEffect(() => {
    if (arrived === heard.current) return;
    heard.current = arrived;
    setBump((n) => n + 1);
  }, [arrived]);
  const toggle = () => {
    setBump((n) => n + 1);
    if (!open) setSince(seen);
    setOpen(!open);
  };

  return (
    <div ref={box} className="flex">
      <button
        type="button"
        className={`btn btn-quiet btn-icon relative ${open ? 'bg-accent-soft! text-accent-text!' : 'text-muted'}`}
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        title="Notifications"
      >
        {/* The bounce is on a wrapper: the header holds its own icons still (.nav-still). */}
        <span key={bump} className={`flex ${bump ? 'ico-bounce' : ''}`}>
          <Bell size={20} weight="bold" />
        </span>
        {unread > 0 && (
          <span aria-hidden="true" className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[0.6875rem] font-semibold leading-none text-surface">
            <RollNumber value={unread > 9 ? '9+' : unread} />
          </span>
        )}
      </button>
      {/* On the body, not in the header: the header's layer is below the calendar's side panel. */}
      {open && createPortal(
        <div ref={panel} style={{ '--edge': `${edge}px` }} className="popover-in fixed top-[calc(3.75rem+var(--app-top))] z-50 flex max-h-[min(28rem,70dvh)] flex-col max-md:inset-x-4 md:right-[var(--edge)] md:w-[22rem] overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-lg">
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-base text-muted">No notifications</p>
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-line py-2 pl-4 pr-2">
                <h2 className="t-title">Notifications</h2>
                <button type="button" className="btn btn-quiet" onClick={clearAll}>Clear all</button>
              </div>
              {/* The list scrolls inside the box, so its scrollbar never squares off the rounded corners. */}
              <ul className="min-h-0 space-y-1 overflow-y-auto overscroll-contain p-2">
                {items.map((n) => (
                  <li key={n.id} className={`flex items-start gap-3 rounded-sm py-3 pl-3 pr-1 ${n.id > since ? 'bg-tint' : ''}`}>
                    <NotificationIcon kind={n.kind} />
                    <NotificationBody n={n} onOpen={() => setOpen(false)}>
                      <span className="ml-auto text-sm">{when(n.at)}</span>
                    </NotificationBody>
                    <button type="button" className="btn btn-quiet btn-icon shrink-0 text-muted" onClick={() => dismiss(n.id)} aria-label={`Clear: ${headline(n)}, ${n.who ?? ''} ${n.rooms.join(' ')}`}>
                      <X size={16} weight="bold" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>,
        // inside the app's own wrapper, which carries the typeface
        document.querySelector('#__next > div'),
      )}
    </div>
  );
}

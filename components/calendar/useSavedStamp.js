import { useEffect, useState } from 'react';
import { api } from '../../lib/useApi';
import { diffDays, monthStart } from '../../lib/dates';
import { LABEL } from './grid/gridLayout';
import { stampIn } from './todayMotion';

/*
  The booking form says which bookings it just saved (window event 'pulse:booking-saved'). The calendar moves to the first one if its
  days are not on screen, scrolls to it and stamps it into place once. The booking is read once from the server, so the stamp waits
  until the calendar's own list shows it as saved, not as it was before an edit.
*/
export function useSavedStamp({ box, bookingList, view, date, days, set }) {
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    let live = true;
    const onSaved = async (e) => {
      const id = e.detail?.ids?.[0];
      if (!id) return;
      try {
        const b = await api(`/api/bookings/${id}`);
        if (live) setSaved({ booking: b, moved: false });
      } catch {} // the save itself worked; there is only nothing to point at
    };
    window.addEventListener('pulse:booking-saved', onSaved);
    return () => {
      live = false;
      window.removeEventListener('pulse:booking-saved', onSaved);
    };
  }, []);

  useEffect(() => {
    if (!saved) return undefined;
    const b = saved.booking;
    if (!saved.moved) {
      const away =
        view === 'day' ? date < b.check_in || date > b.check_out
        : view === 'timeline' ? b.check_out <= date || diffDays(date, b.check_in) >= days
        : monthStart(date) !== monthStart(b.check_in);
      setSaved({ booking: b, moved: true });
      if (away) set({ date: b.check_in });
      return undefined;
    }
    const listed = bookingList.find((x) => x.id === b.id);
    if (!listed || listed.room_id !== b.room_id || listed.check_in !== b.check_in || listed.check_out !== b.check_out) return undefined;
    let timer = 0;
    // A moment for the grid to take its place (a change of dates scrolls it home first).
    const wait = setTimeout(() => {
      const el = box.current?.querySelector(`[data-bid="${b.id}"]`);
      if (!el) return setSaved(null); // the Occupancy view, or a hidden floor: nothing to stamp
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      const at = el.getBoundingClientRect();
      // Timeline and Month both scroll inside their own box: bring the bar clear of the sticky room column or date column and header.
      const grid = el.closest('.scroll-area');
      let moving = false;
      if (grid) {
        const edge = grid.getBoundingClientRect();
        const size = (sel) => grid.querySelector(sel)?.getBoundingClientRect();
        const rows = view === 'timeline';
        const side = size(rows ? '[data-hdr=room]' : '[data-day]')?.width ?? LABEL;
        const head = size(rows ? '[data-day]' : '[data-hdr=room]')?.height ?? 0;
        const left = at.left < edge.left + side || at.left > edge.right - 48 ? at.left - edge.left - side - (rows ? 40 : 8) : 0;
        const top = at.top < edge.top + head || at.top > edge.bottom - 24 ? at.top - edge.top - head - 8 : 0;
        if (left || top) {
          grid.scrollBy({ left, top, behavior });
          moving = true;
        }
      }
      if (at.top < 0 || at.bottom > window.innerHeight - 96) { // clear of the phone's tab bar
        window.scrollBy({ top: at.top - window.innerHeight / 2, behavior });
        moving = true;
      }
      timer = setTimeout(() => { stampIn(el); setSaved(null); }, moving && behavior === 'smooth' ? 350 : 0);
      return undefined;
    }, 120);
    return () => {
      clearTimeout(wait);
      clearTimeout(timer);
    };
  }, [saved, bookingList, view, date, days, set, box]);
}

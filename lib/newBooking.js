// New Booking from anywhere (the tab bar's centre button, or any other button). The page that has its own booking form (calendar,
// bookings) listens for NEW_BOOKING and calls preventDefault; with no listener the calendar is opened with ?new=1 and it opens the form.
export const NEW_BOOKING = 'pulse:new-booking';

// A form hidden into the New Booking button (see dockable in components/Sheet.js) comes back instead of a second one being started.
export function restoreDraft() {
  const dock = document.querySelector('[data-sheet-root][data-docked] [data-sheet-dock]');
  dock?.click();
  return Boolean(dock);
}

export function askNewBooking(router) {
  if (restoreDraft()) return;
  const event = new Event(NEW_BOOKING, { cancelable: true });
  window.dispatchEvent(event);
  if (!event.defaultPrevented) router.push('/?new=1');
}

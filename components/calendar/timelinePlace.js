// Where the Timeline was left: its start date and length, and the day at its left edge counted from that start date (a fraction: it may
// be scrolled to the middle of a day). Kept in memory for this visit, so another view or another page never loses it; opening or
// reloading the app starts fresh. Written on every scroll, so it is a plain variable and nothing redraws.
let place = null; // { date, span, day }

export const timelinePlace = () => place;
export const keepPlace = (next) => { place = next; };
export const forgetPlace = () => { place = null; };
export const placeOn = (date, span) => (place && place.date === date && place.span === span ? place.day : null);

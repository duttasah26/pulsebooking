import { Moon, User } from '@phosphor-icons/react';

// A count shown as an icon and the number with an x: a moon and 4x for four nights, a person and 2x for two guests. Short enough for a bar or a
// list row; the screen reader hears the full words ("4 nights"), and hovering shows them too.
//   kind: 'nights' | 'guests'    n: the number    size: icon size in px    weight: 'fill' (default) or an outline weight, for a tinted card    title: replaces the hover text (for "2 adults, 1 child")
//   words: show "4 nights" in full instead of 4x (the bookings list)
// The icon colour on something in a booking's colour: a deeper step of the same colour, its edge mixed toward the ink. In light, each colour
// keeps as much of its own edge as still shows at 3:1 or better on its card, with room to spare (icons, not words; worked out from the hex
// values in lib/colors.js, so custom colours too); in dark, where the ink is light, three quarters of the edge.
const INK = [38, 31, 28]; // --ink in light
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
function lightShare(colour) {
  const hexes = `${colour.soft} ${colour.border}`.match(/#[0-9a-f]{6}/gi);
  if (!hexes) return 35;
  const custom = colour.key?.startsWith('#');
  const edge = rgb(custom ? colour.key : hexes.at(-1));
  const card = custom ? rgb(colour.key).map((v) => v * 0.28 + 255 * 0.72) : rgb(hexes[0]);
  const bg = lum(card);
  let share = 100;
  while (share > 35 && (bg + 0.05) / (lum(edge.map((v, i) => (v * share + INK[i] * (100 - share)) / 100)) + 0.05) < 3.4) share -= 1;
  return share;
}
export function deepTone(colour) {
  const mix = (share) => `color-mix(in srgb, ${colour.border} ${share}%, var(--ink))`;
  return `color-mix(in srgb, ${mix(lightShare(colour))} var(--tone-light, 100%), ${mix(75)})`;
}

const KINDS = { nights: { Icon: Moon, one: 'night', many: 'nights' }, guests: { Icon: User, one: 'guest', many: 'guests' } };

export default function Count({ kind, n, size = 16, title, className = '', weight = 'fill', words: full = false, iconStyle }) {
  const { Icon, one, many } = KINDS[kind];
  const words = `${n} ${n === 1 ? one : many}`;
  return (
    <span title={title ?? words} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${className}`}>
      <Icon size={size} weight={weight} aria-hidden="true" style={iconStyle} />
      <span aria-hidden="true" className={full ? 'tabular-nums' : 'font-mono'}>{full ? words : `${n}x`}</span>
      <span className="sr-only">{words}</span>
    </span>
  );
}

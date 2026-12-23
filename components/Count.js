import { Moon, User } from '@phosphor-icons/react';

// A count shown as an icon and the number with an x: a moon and 4x for four nights, a person and 2x for two guests. Short enough for a bar or a
// list row; the screen reader hears the full words ("4 nights"), and hovering shows them too.
//   kind: 'nights' | 'guests'    n: the number    size: icon size in px    weight: 'fill' (default) or an outline weight, for a tinted card    title: replaces the hover text (for "2 adults, 1 child")
//   words: show "4 nights" in full instead of 4x (the bookings list)
// The icon colour on something in a booking's colour: a deeper step of the same colour (its edge, mixed toward the ink so it reads at 4.5:1
// in both themes).
export const deepTone = (edge) => `color-mix(in srgb, ${edge} 35%, var(--ink))`;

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

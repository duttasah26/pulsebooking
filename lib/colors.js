import { DEFAULT_SETTINGS } from './settings';

// Booking colours: soft, slightly greyed tints (like coloured index cards, not sweets) with a firmer edge. A booking stores a palette key, a custom hex like "#3b82f6", or null (automatic).
// Automatic = the colour of its status (on hold yellow, confirmed green; changeable in Settings).
const PASTELS = [
  { key: 'rose', name: 'Rose', bg: '#f5e0e3', border: '#c37986' },
  { key: 'coral', name: 'Coral', bg: '#f1d9d3', border: '#c17261' },
  { key: 'peach', name: 'Peach', bg: '#f4e2d5', border: '#c48762' },
  { key: 'sand', name: 'Sand', bg: '#e9e1d5', border: '#a38b60' },
  { key: 'amber', name: 'Amber', bg: '#eee4c5', border: '#a78c49' },
  { key: 'gold', name: 'Gold', bg: '#ede5be', border: '#8f7f3c' },
  { key: 'lime', name: 'Lime', bg: '#dfe8c9', border: '#7b9252' },
  { key: 'olive', name: 'Olive', bg: '#dde1ca', border: '#7b8255' },
  { key: 'mint', name: 'Mint', bg: '#d3e8dd', border: '#568d75' },
  { key: 'aqua', name: 'Aqua', bg: '#d0e9e2', border: '#589b8a' },
  { key: 'teal', name: 'Teal', bg: '#cde5e5', border: '#4f8080' },
  { key: 'cyan', name: 'Cyan', bg: '#d1e6ec', border: '#5496ae' },
  { key: 'sky', name: 'Sky', bg: '#d6e5f2', border: '#5e8eb7' },
  { key: 'periwinkle', name: 'Periwinkle', bg: '#dae0f2', border: '#6b7cbc' },
  { key: 'indigo', name: 'Indigo', bg: '#dfe1f5', border: '#777ebe' },
  { key: 'lilac', name: 'Lilac', bg: '#e6dcf1', border: '#9779be' },
  { key: 'orchid', name: 'Orchid', bg: '#e8d8ec', border: '#a46fb1' },
  { key: 'pink', name: 'Pink', bg: '#f1daeb', border: '#bc75a6' },
  { key: 'blush', name: 'Blush', bg: '#f4e3e8', border: '#c48095' },
  { key: 'stone', name: 'Stone', bg: '#e3e4e7', border: '#838890' },
];

// What each colour looks like in the current theme. In light it is the pastel itself (--tone-light is 100%, --edge-lift 0%). In dark the pastel
// falls away and the fill becomes a rich tint of the colour itself over the dark surface (--fill-tint), the edge is lifted toward light
// (--edge-lift) so it glows against the dark, and the ink on it is light: colour that pops, never a murky wash.
const lift = (c) => `color-mix(in srgb, white var(--edge-lift, 0%), ${c})`;
const themed = (bg, border) => `color-mix(in srgb, ${bg} var(--tone-light, 100%), color-mix(in oklab, ${border} var(--fill-tint, 50%), var(--surface)))`;
const edged = (border) => `color-mix(in srgb, ${lift(border)} var(--edge-keep, 100%), var(--surface))`;
// Large panels (a booking's details card, the booking summary) take `soft` instead of `bg`: the same pastel in light, and in dark a quiet tint, so a
// big area is never a saturated slab while the bars, which are small, stay vivid.
const soft = (bg, border) => `color-mix(in srgb, ${bg} var(--tone-light, 100%), color-mix(in oklab, ${border} var(--soft-tint, 22%), var(--surface)))`;
// Chosen (a picked room or status, an open or selected booking): the item fills with its own colour, bright and clean, under dark words,
// in both themes. Never a darker shade of the pastel (it looks dirty), and never white words (they force the fill dark).
// Worked out here rather than with CSS relative colours, which older phones do not know. Every colour ends at one lightness, so words read the same on all.
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
function measure(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const light = 0.2104542683 * l + 0.793617785 * m - 0.0040720468 * s;
  return { light, strength: Math.hypot(a, bb), angle: Math.atan2(bb, a), hue: (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360 };
}
// Brightened, the booking green (a green with a little blue in it) turns turquoise, so the greens are held to a leaf green,
// and the greens and blue-greens take less strength than the rest, which would look neon.
const isGreen = (hue) => hue > 145 && hue < 175;
const isCool = (hue) => hue > 140 && hue < 230;
function atLightness(hex, L, strengthen) {
  const { strength: own, angle, hue: degrees } = measure(hex);
  const hue = isGreen(degrees) ? (155 * Math.PI) / 180 : angle;
  // A grey stays grey. The strength steps down until the screen can show the colour, so its hue never shifts.
  let c = own < 0.03 ? own : strengthen(own) * (isGreen(degrees) ? 0.9 : isCool(degrees) ? 0.75 : 1);
  for (;;) {
    const A = c * Math.cos(hue);
    const B = c * Math.sin(hue);
    const x = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const y = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const z = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const rgb = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
    if (c < 0.002 || rgb.every((v) => v > -0.0005 && v < 1.0005)) return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`;
    c -= 0.004;
  }
}
// The yellows all take the one yellow of the Place Hold button.
const isYellow = ({ strength, hue }) => strength > 0.07 && hue > 75 && hue < 112;
const chosen = (border) => ({
  backgroundColor: `color-mix(in srgb, ${isYellow(measure(border)) ? '#f0c23c' : atLightness(border, 0.79, () => 0.145)} var(--tone-light, 100%), ${atLightness(border, 0.84, (c) => Math.max(c, 0.13))})`,
  borderColor: 'transparent',
  color: '#231c1a',
});
export const COLORS = PASTELS.map((c) => ({ ...c, bg: themed(c.bg, c.border), soft: soft(c.bg, c.border), border: edged(c.border), chosen: chosen(c.border) }));

// Pickers show only four quick swatches plus a custom colour (the full palette still resolves for anything saved earlier).
// Floors and statuses use one set, bookings and guests another.
export const STATUS_SWATCHES = ['mint', 'gold', 'sky', 'rose'];
export const BOOKING_SWATCHES = ['lilac', 'peach', 'teal', 'pink'];

export const COLOR_KEYS = COLORS.map((c) => c.key);
export const HEX_RE = /^#[0-9a-fA-F]{6}$/;
export const isCustomColor = (value) => typeof value === 'string' && HEX_RE.test(value);

// A custom colour is used as the border; the fill is a light tint of it so dark text stays readable.
const customStyle = (hex) => ({
  key: hex,
  name: 'Custom',
  soft: `color-mix(in srgb, color-mix(in srgb, ${hex} 28%, white) var(--tone-light, 100%), color-mix(in oklab, ${hex} var(--soft-tint, 22%), var(--surface)))`,
  // A very light colour is brought down before it tints the dark surface, or the light words on it could not be read.
  bg: `color-mix(in srgb, color-mix(in srgb, ${hex} 28%, white) var(--tone-light, 100%), color-mix(in srgb, ${measure(hex).light > 0.68 ? atLightness(hex, 0.68, (c) => c) : lift(hex)} 50%, var(--surface)))`,
  border: edged(hex),
  chosen: chosen(hex),
});

// The style for a stored value, or undefined when it is empty or unknown.
export const resolveColor = (value) => COLORS.find((c) => c.key === value) ?? (isCustomColor(value) ? customStyle(value) : undefined);

const STONE = COLORS.find((c) => c.key === 'stone');

// Header box colour of a room: one per floor (first digit of the room number), set in Settings.
export const floorColor = (room, settings = DEFAULT_SETTINGS) => resolveColor(settings.floorColors[String(room.number)[0]]) ?? STONE;

// A room number's colour: its floor's pastel with its own edge. The default floor pastels (yellow-green, orange, sky blue)
// are different hues from the Confirmed and On hold colours, so a room number is not mistaken for a status.
export function roomShade(room, settings = DEFAULT_SETTINGS) {
  const tone = floorColor(room, settings);
  return { fill: tone.bg, edge: tone.border, chosen: tone.chosen };
}

// Colour of a booking that has none of its own: by status. Checked in counts as confirmed; finished or cancelled go grey.
export function statusColor(status, settings = DEFAULT_SETTINGS) {
  if (status === 'checked_out' || status === 'cancelled') return STONE;
  const key = status === 'on_hold' ? 'on_hold' : 'confirmed';
  return resolveColor(settings.statusColors[key]) ?? resolveColor(DEFAULT_SETTINGS.statusColors[key]);
}

// The colour of the first or last day of a stay in the date picker (which: 'checkIn' | 'checkOut'), set in Settings.
export const stayColor = (which, settings = DEFAULT_SETTINGS) => resolveColor(settings.stayColors?.[which]) ?? resolveColor(DEFAULT_SETTINGS.stayColors[which]);

// A booking's own colour, else its guest's colour, else the colour of its status.
export const colorFor = (b, settings = DEFAULT_SETTINGS) => resolveColor(b.color) ?? resolveColor(b.guest_color) ?? statusColor(b.status, settings);

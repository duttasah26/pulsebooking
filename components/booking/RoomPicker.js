import { useState } from 'react';
import DrawCheck from '../DrawCheck';
import { useSettings } from '../SettingsProvider';
import { roomShade } from '../../lib/colors';

// Rooms grouped by floor (the first digit of the number): one row of chips per floor, with no floor name (the floor colour and the number say it).
function byFloor(rooms) {
  const floors = new Map();
  for (const r of rooms) {
    const floor = String(r.number)[0];
    floors.set(floor, [...(floors.get(floor) ?? []), r]);
  }
  return [...floors.entries()];
}

// A chosen room chip: its floor colour, stronger. In light the fill deepens under ink words; in dark it turns light under dark words,
// so it stands out as much and the words stay above 4.5:1.
export const chosenStyle = (shade) => ({
  backgroundColor: `color-mix(in srgb, color-mix(in srgb, ${shade.edge} 55%, ${shade.fill}) var(--tone-light, 100%), color-mix(in srgb, ${shade.edge} 55%, var(--ink)))`,
  color: 'color-mix(in srgb, var(--ink) var(--tone-light, 100%), var(--canvas))',
  borderColor: shade.edge,
});

// Create mode: tap one or several rooms to book them together. Each room is a chip in its floor's colour, the same as on
// the calendar; a chosen room has a stronger fill of that colour and a tick (no ring, no change of size); a room already booked
// on the chosen days is hatched, and tapping it says why instead of choosing it.
export default function RoomPicker({ rooms, roomIds, roomTaken, onToggle }) {
  const { settings } = useSettings();
  const [why, setWhy] = useState(null); // the taken room that was last tapped
  const refused = rooms.find((r) => r.id === why && !roomIds.includes(r.id) && roomTaken(r.id));
  return (
    <div className="space-y-2" role="group" aria-label="Rooms">
      {byFloor(rooms).map(([floor, list]) => (
        <div key={floor}>
          <div className="grid grid-cols-5 gap-2 min-[400px]:grid-cols-6">
            {list.map((r) => {
              const on = roomIds.includes(r.id);
              const taken = roomTaken(r.id);
              const busy = taken && !on;
              const shade = roomShade(r, settings);
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={on}
                  aria-disabled={busy || undefined}
                  title={busy ? `Room ${r.number} is booked on these days` : `Room ${r.number}`}
                  onClick={() => { setWhy(busy ? r.id : null); if (!busy) onToggle(r.id); }}
                  className={`relative inline-flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-lg border px-0 font-mono text-base font-semibold transition-colors duration-200 ease-out ${busy ? 'hatch cursor-not-allowed text-muted opacity-60' : ''}`}
                  style={busy ? undefined : on ? chosenStyle(shade) : { backgroundColor: shade.fill, borderColor: shade.edge }}
                >
                  {r.number}
                  {on && <DrawCheck size={12} className="absolute right-0.5 top-0.5" />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {refused && (
        <p key={refused.id} role="status" className="animate-fade rounded-lg bg-danger-soft px-3 py-2 text-base font-medium text-danger">
          Room {refused.number} is booked on these days
        </p>
      )}
    </div>
  );
}

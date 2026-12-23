import { useState } from 'react';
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

// Create mode: tap one or several rooms to book them together. Each room is a chip in its floor's colour, the same as on
// the calendar; a chosen room is that colour at full strength (no ring, no tick, no change of size; aria-pressed says it); a room already booked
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
                  className={`inline-flex min-h-11 min-w-0 items-center justify-center rounded-lg border px-0 font-mono text-base font-semibold transition-colors duration-150 ease-[ease] ${busy ? 'hatch cursor-not-allowed text-muted opacity-60' : ''}`}
                  style={busy ? undefined : on ? shade.chosen : { backgroundColor: shade.fill, borderColor: shade.edge }}
                >
                  {r.number}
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

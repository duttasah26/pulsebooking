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
// the calendar; a chosen room has a dark ring and a tick; a room already booked on the chosen days is hatched and cannot
// be tapped. Pointing at a free room makes its chip grow a little (not with reduced motion).
export default function RoomPicker({ rooms, roomIds, roomTaken, onToggle }) {
  const { settings } = useSettings();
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
                  disabled={busy}
                  title={busy ? `Room ${r.number} is booked on these days` : `Room ${r.number}`}
                  onClick={() => onToggle(r.id)}
                  className={`inline-flex min-h-11 min-w-0 items-center justify-center gap-0.5 rounded-lg border px-0 font-mono text-base font-semibold transition-[box-shadow,transform] duration-300 ease-out enabled:hover:scale-[1.04] enabled:hover:z-10 motion-reduce:enabled:hover:scale-100 disabled:cursor-not-allowed ${busy ? 'hatch text-muted opacity-60' : ''} ${on ? 'ring-2 ring-ink ring-offset-2' : ''}`}
                  style={busy ? undefined : { backgroundColor: shade.fill, borderColor: shade.edge }}
                >
                  {r.number}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

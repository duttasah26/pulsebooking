import { useEffect } from 'react';
import { useSettings } from '../SettingsProvider';
import { colorFor } from '../../lib/colors';
import { STATUS_LABEL } from '../../lib/status';

// While an existing booking is being edited: a dashed ghost bar on the calendar shows where it would be with the new days, times,
// room, colour or status (the real bar fades), so the change can be seen before it is saved. Nothing is drawn while nothing differs.
// f is the useBookingForm state; does nothing for a new booking.
export function useEditGhost(f, onPreview) {
  const { settings } = useSettings();
  const original = f.booking;
  const on = f.edit && Boolean(onPreview);
  const several = f.targets.length > 1;
  const roomIdsNow = several ? f.targets.map((t) => t.room_id) : f.roomIds;
  const statusChanged = on && f.status !== original.status;
  const colorChanged = on && (f.color || null) !== (original.color || null);
  const stayChanged = on && (
    f.checkIn !== original.check_in || f.checkOut !== original.check_out ||
    (f.checkInTime || null) !== (original.check_in_time || null) || (f.checkOutTime || null) !== (original.check_out_time || null) ||
    (!several && f.roomIds[0] !== original.room_id));
  const changed = statusChanged || colorChanged || stayChanged;
  useEffect(() => {
    if (!on) return;
    if (changed && f.nights >= 1) {
      const tone = colorFor({ ...original, color: f.color, status: f.status }, settings);
      onPreview({
        roomIds: roomIdsNow, checkIn: f.checkIn, checkOut: f.checkOut, checkInTime: f.checkInTime || undefined, checkOutTime: f.checkOutTime || undefined,
        tone, status: f.status, locked: true, replaces: f.targets.map((t) => t.id),
        // Says what is different: the new status when it changed, otherwise that these are new days or a new room.
        name: `${original.name}, ${statusChanged ? STATUS_LABEL[f.status] : colorChanged && !stayChanged ? 'new colour' : 'new'}`,
      });
    } else onPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, changed, f.checkIn, f.checkOut, f.checkInTime, f.checkOutTime, f.nights, roomIdsNow.join(','), f.color, f.status]);
}

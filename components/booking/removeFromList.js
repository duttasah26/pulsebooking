import { api } from '../../lib/useApi';

// Delete bookings from a list: they leave the screen at once and the server is told after. A refusal brings them back and says why.
// A deleted booking offers Undo; a hold is removed for good on the server, so Undo makes it again.
//   targets: the bookings    drop(ids): take them off the screen    reload(): ask the server again    toast: from useToast
export async function removeFromList({ targets, drop, reload, toast }) {
  const real = targets.filter((t) => t.id > 0);
  if (!real.length) return;
  drop(new Set(real.map((t) => t.id)));
  const settled = await Promise.allSettled(real.map((t) => api(`/api/bookings/${t.id}`, { method: 'DELETE' })));
  reload();
  const failed = settled.find((r) => r.status === 'rejected');
  if (failed) return toast({ message: `Not deleted: ${failed.reason.message}`, tone: 'problem' });
  const holds = real.every((t) => t.status === 'on_hold');
  toast({
    message: holds ? (real.length > 1 ? 'Holds removed' : 'Hold removed') : real.length > 1 ? `${real.length} bookings deleted` : 'Booking deleted',
    tone: 'info',
    removal: true,
    actionLabel: 'Undo',
    onAction: async () => {
      try {
        await Promise.all(real.map((b, i) => {
          if (settled[i].value.gone) return null;
          if (!settled[i].value.hold) return api(`/api/bookings/${b.id}/restore`, { method: 'POST' });
          return api('/api/bookings', {
            method: 'POST',
            body: {
              room_ids: [b.room_id], check_in: b.check_in, check_out: b.check_out, status: 'on_hold', group_id: b.group_id,
              color: b.color, label: b.label, organization: b.organization, check_in_time: b.check_in_time, check_out_time: b.check_out_time,
            },
          });
        }));
      } catch (err) {
        toast({ message: `Could not undo: ${err.message}`, tone: 'problem' });
      }
      reload();
    },
  });
}

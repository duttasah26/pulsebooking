import { useApi, api } from '../../lib/useApi';
import { fmtDateTime } from '../../lib/dates';
import { useToast } from '../Toast';
import ListNote from '../bookings/ListNote';
import { SETTLED, useSettled } from '../bookings/listMotion';

// The Deleted tab: guests that were deleted, newest first, each with a Restore button. Restoring puts them back in the guest list
// with all their old stays; nothing was removed when they were deleted. onRestored lets the page refresh its own list.
export default function DeletedGuests({ onRestored, onShowGuests }) {
  const toast = useToast();
  const list = useApi('/api/guests?deleted=1&sort=name');
  const guests = (list.data ?? []).slice().sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));

  const settled = useSettled('deleted-guests', Boolean(list.data));

  const restore = async (g) => {
    list.mutate((all) => all.filter((x) => x.id !== g.id)); // gone from here at once; a refusal brings it back
    try {
      await api(`/api/guests/${g.id}/restore`, { method: 'POST' });
      toast({ message: `${g.name} restored`, duration: 3000, tone: 'done' });
      list.reload();
      onRestored?.();
    } catch (err) {
      list.reload();
      toast({ message: `Could not restore: ${err.message}`, tone: 'problem' });
    }
  };

  if (list.error) {
    return (
      <ListNote alert title={`Could not load deleted guests: ${list.error.message}. Check the connection and try again.`}>
        <button type="button" className="btn" onClick={list.reload}>Try Again</button>
      </ListNote>
    );
  }
  if (!list.data) return <div className="skeleton h-[4.5rem] rounded-lg" aria-busy="true" aria-label="Loading deleted guests…" />;
  if (!guests.length) {
    return (
      <ListNote title="No Deleted Guests">
        <button type="button" className="btn btn-soft" onClick={onShowGuests}>Show Guests</button>
      </ListNote>
    );
  }
  return (
    <ul className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface ${settled ? SETTLED : ''}`}>
      {guests.map((g, i) => (
        <li key={g.id} style={{ '--i': i }} className="row-in flex min-h-[4.5rem] items-center gap-4 px-4 py-3 md:px-6">
          <span className="min-w-0 flex-1">
            <span className="block text-[1.0625rem] font-semibold [overflow-wrap:break-word] sm:truncate">{g.name}</span>
            <span className="block text-[0.9375rem] text-muted">
              Deleted {fmtDateTime(g.deleted_at)}{g.deleted_by ? ` by ${g.deleted_by}` : ''}
            </span>
          </span>
          <button type="button" className="btn btn-sm" onClick={() => restore(g)}>Restore</button>
        </li>
      ))}
    </ul>
  );
}

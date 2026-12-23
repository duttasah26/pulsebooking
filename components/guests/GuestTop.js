import { Buildings, CalendarBlank, Phone } from '@phosphor-icons/react';
import { fmtDayMonthYear } from '../../lib/dates';

// What the desk wants first on a guest's page: company, latest stay and the number to ring. The list row on a phone has no room for
// the first two, so they are here. The loading sheet draws the same block from the row, so nothing moves when the guest arrives.
export const lastStayOf = (guest) => (guest.bookings ?? []).filter((b) => !b.deleted_at).map((b) => b.check_in).sort().pop();

export default function GuestTop({ organization, last, phone }) {
  return (
    <div className="card space-y-3">
      <div className="space-y-1 text-base">
        <p className="flex items-center gap-2">
          <Buildings size={20} aria-hidden="true" className="shrink-0 text-muted" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{organization || 'No company'}</span>
        </p>
        <p className="flex items-center gap-2">
          <CalendarBlank size={20} aria-hidden="true" className="shrink-0 text-muted" />
          <span>{last ? `Latest stay ${fmtDayMonthYear(last)}` : 'No stays yet'}</span>
        </p>
      </div>
      {phone && (
        <a href={`tel:${phone.replace(/[^+\d]/g, '')}`} className="btn btn-soft w-full gap-2" aria-label={`Call ${phone}`}>
          <Phone size={20} aria-hidden="true" /> {phone}
        </a>
      )}
    </div>
  );
}

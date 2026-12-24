import { useState } from 'react';
import { Buildings, Users } from '@phosphor-icons/react';
import { SETTLED, useSettled } from '../bookings/listMotion';
import SearchBox from '../SearchBox';
import Sheet from '../Sheet';
import ColorPicker from '../booking/ColorPicker';
import { useToast } from '../Toast';
import ListNote from '../bookings/ListNote';
import { api, useApi } from '../../lib/useApi';
import { resolveColor } from '../../lib/colors';

// The Companies tab of Guests: every organization typed on a guest or a booking, with how many guests and stays it has and its
// preset colour. A company's colour is given to its guests, so their bookings show it on the calendar; a new booking for the company
// starts with it too.
export default function CompanyList({ onSearchGuests, onNewGuest }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null); // company name
  const list = useApi(`/api/companies?q=${encodeURIComponent(q)}`);
  const companies = list.data ?? [];
  const settled = useSettled('companies', Boolean(list.data));
  const company = companies.find((c) => c.name === open);

  const setColor = async (color) => {
    list.mutate((all) => all.map((c) => (c.name === open ? { ...c, color } : c)));
    try {
      await api('/api/companies', { method: 'PATCH', body: { name: open, color } });
      list.reload();
    } catch (err) {
      list.reload();
      toast({ message: `Could not save the colour: ${err.message}`, important: true, tone: 'problem' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="mx-auto w-full max-w-4xl">
        <SearchBox value={q} onChange={setQ} label="Search companies" placeholder="Search companies…" />
      </div>
      {list.error && (
        <ListNote alert title={`Could not load companies: ${list.error.message}. Check the connection and try again.`}>
          <button type="button" className="btn" onClick={list.reload}>Try Again</button>
        </ListNote>
      )}
      {!list.data && !list.error ? (
        <div className="space-y-px" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-[4.5rem] rounded-lg" />)}</div>
      ) : list.error && !companies.length ? null : companies.length === 0 ? (
        q ? (
          <ListNote title={`No company matches “${q}”.`}>
            <button type="button" className="btn" onClick={() => setQ('')}>Clear Search</button>
          </ListNote>
        ) : (
          <ListNote title="No Companies Yet">
            <button type="button" className="btn btn-soft" onClick={onNewGuest}>New Guest</button>
          </ListNote>
        )
      ) : (
        <ul className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface ${settled ? SETTLED : ''}`}>
          {companies.map((c, i) => {
            const tone = resolveColor(c.color);
            return (
              <li key={c.name} className="row-in" style={{ '--i': i }}>
                <button type="button" onClick={() => setOpen(c.name)} className="flex min-h-[4.5rem] w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-2 md:px-6">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-md border" style={tone ? { backgroundColor: tone.bg, borderColor: tone.border } : undefined}>
                    <Buildings size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[1.0625rem] font-semibold [overflow-wrap:break-word] sm:truncate">{c.name}</span>
                    <span className="mt-1 flex items-center gap-1 text-[0.9375rem] text-muted">
                      <Users size={14} aria-hidden="true" /> {c.guests} {c.guests === 1 ? 'guest' : 'guests'}, {c.stays} {c.stays === 1 ? 'booking' : 'bookings'}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {company && (
        <Sheet title={company.name} onClose={() => setOpen(null)}>
          <div className="space-y-6">
            <p className="text-base text-muted">{company.guests} {company.guests === 1 ? 'guest' : 'guests'}, {company.stays} {company.stays === 1 ? 'booking' : 'bookings'}</p>
            <ColorPicker
              id="company-color"
              label="Preset colour"
              autoLabel="None"
              color={company.color}
              onChange={setColor}
            />
            <button type="button" className="btn btn-soft btn-block" onClick={() => { onSearchGuests(company.name); setOpen(null); }}>
              Show Its Guests
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

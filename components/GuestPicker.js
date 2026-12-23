import { useEffect, useState } from 'react';
import { Buildings, Envelope, MagnifyingGlass, Phone, Plus, User } from '@phosphor-icons/react';
import FieldLabel from './FieldLabel';
import ColorPicker from './booking/ColorPicker';
import { useApi, useDebounced } from '../lib/useApi';
import { fmtDayMonthYear } from '../lib/dates';
import { resolveColor } from '../lib/colors';

const contact = (g) => [g.phone, g.email].filter(Boolean).join(', ');

/*
  Pick an existing guest or add a new one.
  Names are not unique, so matches show phone / email and the last stay.
  onChange receives { guestId, guest } for an existing guest, { newGuest: {name, phone, email, organization, color} } for a new one,
  or null while nothing valid is chosen.
  restore: what a saved draft of a new booking held, { choice, typed }; give the picker a new key when it arrives.
*/
export default function GuestPicker({ initial, restore, onChange, onQuery, tone }) {
  const back = restore?.choice;
  const [selected, setSelected] = useState(back?.guest ?? initial ?? null);
  const [query, setQuery] = useState(back ? '' : restore?.typed ?? '');
  const [adding, setAdding] = useState(Boolean(back?.newGuest));
  const [draft, setDraft] = useState({ name: '', phone: '', email: '', organization: '', color: null, ...back?.newGuest });

  const debounced = useDebounced(query.trim());
  const search = useApi(!selected && !adding && debounced.length >= 2 ? `/api/guests?q=${encodeURIComponent(debounced)}` : null);
  const found = search.data ?? [];
  const matches = found.slice(0, 30); // the list scrolls; the server sends at most 100, so a name shared by hundreds still needs a few more letters

  // Lets a hold use whatever was typed here as its label, even if no guest was picked.
  useEffect(() => {
    onQuery?.(selected ? '' : adding ? draft.name : query.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, selected, adding, draft.name]);

  useEffect(() => {
    if (selected) onChange({ guestId: selected.id, guest: selected });
    else if (adding && draft.name.trim()) onChange({ newGuest: draft });
    else onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, adding, draft]);

  if (selected) {
    return (
      <div className="animate-fade">
        <FieldLabel icon={User} as="span" hidden>Guest</FieldLabel>
        <div
          className="flex items-center gap-3 rounded-lg bg-surface p-4"
          style={(tone ?? resolveColor(selected.color)) ? { backgroundColor: (tone ?? resolveColor(selected.color)).soft ?? (tone ?? resolveColor(selected.color)).bg, borderColor: (tone ?? resolveColor(selected.color)).border } : undefined}
        >
          
          <div className="min-w-0 flex-1">
            <p className="truncate text-[1.0625rem] font-semibold">{selected.name}</p>
            <p className="truncate text-[0.9375rem] text-muted">
              {/* A guest brought back from a draft carries no phone or email at all (undefined): nothing is claimed about them. */}
              {[contact(selected) || (selected.phone === undefined ? '' : 'No phone or email'), selected.organization].filter(Boolean).join(', ')}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => { setSelected(null); setQuery(''); }}>
            Change
          </button>
        </div>
      </div>
    );
  }

  if (adding) {
    const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.value });
    return (
      <fieldset className="space-y-3">
        <FieldLabel icon={User} as="legend">New Guest</FieldLabel>
        <div>
          <FieldLabel icon={User} htmlFor="ng-name">Name</FieldLabel>
          <input id="ng-name" name="guest-name" className="field" value={draft.name} onChange={set('name')} autoComplete="off" autoFocus={!restore} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel icon={Phone} htmlFor="ng-phone">Phone (optional)</FieldLabel>
            <input id="ng-phone" name="guest-phone" type="tel" inputMode="tel" className="field" value={draft.phone} onChange={set('phone')} autoComplete="off" placeholder="+91 98450 12345" />
          </div>
          <div>
            <FieldLabel icon={Envelope} htmlFor="ng-email">Email (optional)</FieldLabel>
            <input id="ng-email" name="guest-email" type="email" inputMode="email" className="field" value={draft.email} onChange={set('email')} autoComplete="off" spellCheck={false} placeholder="name@example.com" />
          </div>
        </div>
        <div>
          <FieldLabel icon={Buildings} htmlFor="ng-org">Organization (optional)</FieldLabel>
          <input id="ng-org" name="guest-organization" className="field" value={draft.organization} onChange={set('organization')} autoComplete="off" />
        </div>
        <ColorPicker
          id="ng-color-label"
          label="Guest colour (optional)"
          autoLabel="None"
          color={draft.color}
          onChange={(color) => setDraft({ ...draft, color })}
        />
        <button type="button" className="btn btn-quiet" onClick={() => { setAdding(false); setQuery(draft.name); }}>
          Back to Search
        </button>
      </fieldset>
    );
  }

  return (
    <div>
      <FieldLabel icon={User} htmlFor="guest-search" hidden>Guest</FieldLabel>
      <div className="relative">
        <MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          id="guest-search"
          name="guest-search"
          type="search"
          spellCheck={false}
          className="field pl-12"
          placeholder="Search by name, phone or email…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
        />
      </div>
      {debounced.length >= 2 && (
        <div className="mt-2 space-y-2">
          {(matches.length > 0 || search.loading) && (
            <ul className="max-h-72 divide-y divide-line overflow-y-auto overscroll-contain border-y border-line bg-surface">
              {matches.map((g) => (
                <li key={g.id}>
                  <button type="button" className="flex min-h-14 w-full flex-col items-start justify-center px-4 py-3 text-left hover:bg-surface-2" onClick={() => setSelected(g)}>
                    <span className="font-semibold">{g.name}</span>
                    <span className="text-[0.9375rem] text-muted">
                      {contact(g) || 'No phone or email'}
                      {g.organization ? `, ${g.organization}` : ''}
                      {Number(g.stays) > 0 && `, ${g.stays} stay${Number(g.stays) === 1 ? '' : 's'}, last ${fmtDayMonthYear(g.last_check_in)}`}
                    </span>
                  </button>
                </li>
              ))}
              {search.loading && matches.length === 0 && <li className="px-4 py-3 text-[0.9375rem] text-muted">Searching…</li>}
            </ul>
          )}
          {found.length > matches.length && <p className="px-1 text-[0.9375rem] text-muted">Showing {matches.length} of {found.length}{found.length >= 100 ? '+' : ''}. Type more to narrow it down.</p>}
          {/* Stays in view at the bottom of the panel while the list is on screen, never at the end of a long scroll. */}
          <div className="sticky bottom-[4.75rem] z-10 bg-surface pb-1 pt-1">
          <button
            type="button"
            className="btn btn-block btn-soft"
            onClick={() => { setAdding(true); setDraft({ name: query.trim(), phone: '', email: '', organization: '', color: null }); }}
          >
            <Plus className="ico-turn" size={18} weight="bold" aria-hidden="true" /> Add &ldquo;{query.trim()}&rdquo; as a New Guest
          </button>
          </div>
        </div>
      )}
    </div>
  );
}

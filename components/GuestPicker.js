import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Buildings, Envelope, MagnifyingGlass, Phone, Plus, User } from '@phosphor-icons/react';
import FieldLabel from './FieldLabel';
import ColorPicker from './booking/ColorPicker';
import { api } from '../lib/useApi';
import { useGuestList } from '../lib/guestList';
import { indexGuests, rankGuests, searchGuests } from '../lib/guestMatch';
import { fmtDayMonthYear } from '../lib/dates';
import { resolveColor } from '../lib/colors';

const contact = (g) => [g.phone, g.email].filter(Boolean).join(', ');
const SHOWN = 30; // the list scrolls; a name shared by hundreds needs a few more letters
const looksLikePhone = (text) => /^\+?[\d\s()-]{3,}$/.test(text);

/*
  Matches as they are typed. The kept list (lib/guestList.js) is searched right here, from the first letter. Until it has arrived, or
  when the hotel has more guests than it holds, the server is asked instead, and an answer for older text is never shown.
  With nothing typed there are none, so the form stays short.
*/
function useMatches(typed) {
  const { list, error, reload } = useGuestList();
  const index = useMemo(() => indexGuests(list?.guests ?? []), [list]);
  const remote = Boolean(typed) && (!list || list.more);
  const [answer, setAnswer] = useState({ typed: null, rows: [], error: null });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!remote) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      api(`/api/guests?q=${encodeURIComponent(typed)}`)
        .then((rows) => live && setAnswer({ typed, rows: rankGuests(rows, typed), error: null }))
        .catch((e) => live && setAnswer({ typed, rows: [], error: e }));
    }, 120);
    return () => { live = false; clearTimeout(timer); };
  }, [remote, typed, tries]);
  const local = useMemo(() => (typed && !remote ? searchGuests(index, typed) : []), [index, typed, remote]);

  const current = answer.typed === typed;
  const rows = !remote ? local : current ? answer.rows : [];
  return {
    rows,
    searching: remote && !current,
    failed: remote ? current && Boolean(answer.error) : !list && Boolean(error),
    retry: () => { setAnswer({ typed: null, rows: [], error: null }); setTries((n) => n + 1); reload(); },
  };
}

/*
  The height of the results: from where the list stands down to the footer or the phone's keyboard, keeping the button under it in
  sight when there is room. It only ever sizes the list: nothing here scrolls the form.
*/
function useFit(root, deps) {
  const [height, setHeight] = useState(288);
  const fit = () => {
    const box = root.current;
    const list = box?.querySelector('[data-guest-results]');
    if (!list) return;
    const view = window.visualViewport;
    let limit = view ? view.offsetTop + view.height : window.innerHeight;
    const sheet = box.closest('[data-scroll-body]');
    if (sheet) {
      limit = Math.min(limit, sheet.getBoundingClientRect().bottom);
      const foot = [...sheet.querySelectorAll('.sticky.bottom-0')].find((el) => el.offsetParent);
      if (foot) limit = Math.min(limit, foot.getBoundingClientRect().top);
    }
    const at = list.getBoundingClientRect();
    const below = box.querySelector('[data-guest-add]').getBoundingClientRect().bottom - at.bottom;
    setHeight(Math.round(Math.min(288, Math.max(112, limit - at.top - below - 8))));
  };
  const latest = useRef(fit);
  latest.current = fit;
  useLayoutEffect(() => { latest.current(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const again = () => latest.current();
    window.visualViewport?.addEventListener('resize', again);
    window.addEventListener('resize', again);
    return () => {
      window.visualViewport?.removeEventListener('resize', again);
      window.removeEventListener('resize', again);
    };
  }, []);
  return height;
}

/*
  Keeps the search field where it is while results come and go. A phone's sheet is as tall as what is in it, so it is held at its
  full height; and a form scrolled to its end would slide down when results leave, so enough room is held until it would not.
*/
function useStill(root) {
  useLayoutEffect(() => {
    const panel = root.current?.closest('[data-sheet-panel]');
    if (!panel || getComputedStyle(panel).maxHeight === 'none') return undefined; // a side panel is always full height
    panel.style.minHeight = window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches ? '96dvh' : '92dvh';
    return () => { panel.style.minHeight = ''; };
  }, [root]);
  // The height `part` must keep, if what is in it were to go, for the form not to move.
  return (part) => {
    const sheet = part?.closest('[data-scroll-body]');
    if (!sheet || !sheet.scrollTop) return 0;
    return Math.max(0, sheet.scrollTop + sheet.clientHeight - (sheet.scrollHeight - part.offsetHeight));
  };
}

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

  const typed = query.trim();
  const { rows, searching, failed, retry } = useMatches(typed);
  const matches = rows.slice(0, SHOWN);
  const [active, setActive] = useState(-1); // the result the arrow keys are on
  const box = useRef(null);
  const listId = useId();
  const height = useFit(box, [typed, matches.length, searching, failed]);
  const needed = useStill(box);
  const results = useRef(null);
  const [held, setHeld] = useState(0); // room kept under the chosen guest's card, see useStill
  const type = (text) => {
    if (results.current) results.current.style.minHeight = `${needed(results.current)}px`;
    setQuery(text);
    setActive(-1);
  };
  const choose = (guest) => {
    setHeld(needed(box.current));
    setSelected(guest);
  };
  // The list scrolls to the result the arrow keys are on; the form does not (scrollIntoView would move both).
  useEffect(() => {
    const option = box.current?.querySelector('[aria-selected="true"]');
    if (!option) return;
    const list = option.closest('[data-guest-results]');
    const a = option.getBoundingClientRect();
    const b = list.getBoundingClientRect();
    list.scrollTop += Math.min(0, a.top - b.top) + Math.max(0, a.bottom - b.bottom);
  }, [active]);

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
      <div ref={box} style={{ minHeight: held }}>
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
        <button type="button" className="btn btn-quiet" onClick={() => { setAdding(false); setQuery(draft.name || draft.phone); }}>
          Back to Search
        </button>
      </fieldset>
    );
  }

  const addNew = () => {
    const phone = looksLikePhone(typed);
    setAdding(true);
    setDraft({ name: phone ? '' : typed, phone: phone ? typed : '', email: '', organization: '', color: null });
  };
  const keys = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, Math.min(matches.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && (typed || active >= 0)) {
      e.preventDefault(); // Enter here chooses a guest; it never moves the form on
      if (matches[active]) choose(matches[active]);
    } else if (e.key === 'Escape' && (query || active >= 0)) {
      e.preventDefault();
      e.stopPropagation(); // the first Escape clears the search, the next one closes the sheet
      type('');
    }
  };
  // A long name is cut in its middle: the end of it, and the words around it, always show.
  const cut = typed.length > 10 ? typed.length - 4 : typed.length;

  return (
    <div ref={box}>
      <FieldLabel icon={User} htmlFor="guest-search" hidden>Guest</FieldLabel>
      <div className="relative">
        <MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          id="guest-search"
          name="guest-search"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-activedescendant={matches[active] ? `${listId}-${matches[active].id}` : undefined}
          spellCheck={false}
          className="field pl-12"
          placeholder="Name, phone or email…"
          value={query}
          onChange={(e) => type(e.target.value)}
          onKeyDown={keys}
          autoComplete="off"
        />
      </div>
      <p className="sr-only" role="status">{typed && !searching ? `${rows.length} ${rows.length === 1 ? 'guest' : 'guests'} found` : ''}</p>
      <div ref={results}>
      {failed && (
        <p role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-danger-soft px-4 py-2 text-base text-danger">
          Could not load guests.
          <button type="button" className="btn" onClick={retry}>Try Again</button>
        </p>
      )}
      {(matches.length > 0 || searching) && (
        <ul
          id={listId}
          data-guest-results
          role="listbox"
          aria-label="Matching guests"
          className="mt-2 divide-y divide-line overflow-y-auto overscroll-contain border-y border-line bg-surface"
          style={{ maxHeight: height }}
        >
          {matches.map((g, i) => (
            <li key={g.id} role="presentation">
              <button
                type="button"
                id={`${listId}-${g.id}`}
                role="option"
                aria-selected={i === active}
                tabIndex={-1}
                className={`flex min-h-14 w-full flex-col items-start justify-center px-4 py-2 text-left hover:bg-surface-2 ${i === active ? 'bg-tint' : ''}`}
                onClick={() => choose(g)}
              >
                <span className="max-w-full truncate font-semibold">{g.name}</span>
                <span className="line-clamp-2 max-w-full text-[0.9375rem] text-muted [overflow-wrap:anywhere]">
                  {/* One way to reach them: the email only when it is what was typed, or all there is. */}
                  {(typed.length > 2 && g.email?.toLowerCase().includes(typed.toLowerCase()) && !g.name.toLowerCase().includes(typed.toLowerCase()) ? g.email : g.phone || g.email) || 'No phone or email'}
                  {Number(g.stays) > 0 && `, ${g.stays} stay${Number(g.stays) === 1 ? '' : 's'}, last ${fmtDayMonthYear(g.last_check_in)}`}
                  {g.organization ? `, ${g.organization}` : ''}
                </span>
              </button>
            </li>
          ))}
          {searching && <li role="presentation" className="px-4 py-3 text-[0.9375rem] text-muted">Searching…</li>}
        </ul>
      )}
      {typed && rows.length > matches.length && <p className="mt-2 px-1 text-[0.9375rem] text-muted">Showing {matches.length} of {rows.length}. Type more to narrow it down.</p>}
      </div>
      <button type="button" data-guest-add className="btn btn-block btn-primary mt-2 px-3" aria-label={typed ? `Add “${typed}” as New Guest` : undefined} onClick={addNew}>
        <Plus size={20} weight="bold" aria-hidden="true" />
        {typed ? (
          <span className="flex min-w-0">
            <span className="shrink-0">Add “</span>
            <span className="truncate whitespace-pre">{typed.slice(0, cut)}</span>
            <span className="shrink-0 whitespace-pre">{typed.slice(cut)}</span>
            <span className="shrink-0">” as New Guest</span>
          </span>
        ) : 'Add New Guest'}
      </button>
    </div>
  );
}

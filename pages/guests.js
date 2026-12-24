import { Fragment, useRef, useState } from 'react';
import DateField from '../components/DateField';
import { Bed, Buildings, CalendarBlank, Hash, Phone, PhoneSlash, Plus, Stack, Star, Trash, Users } from '@phosphor-icons/react';
import Layout from '../components/Layout';
import ListPageSkeleton, { ListRowsSkeleton } from '../components/ListPageSkeleton';
import FilterDock, { FilterChips, MoreFilters, PhoneFilter } from '../components/FilterDock';
import TitleSwitch from '../components/bookings/TitleSwitch';
import { SETTLED, useSettled, useWash } from '../components/bookings/listMotion';
import RollNumber from '../components/RollNumber';
import SearchBox from '../components/SearchBox';
import ViewsBar from '../components/ViewsBar';
import FilterBar from '../components/FilterBar';
import ViewOptions from '../components/ViewOptions';
import { ChipGroup, NumberRange, Segmented } from '../components/FilterParts';
import { DOCK_GRID } from '../components/Dock';
import FilterSortPanel from '../components/bookings/FilterSortPanel';
import GuestRow, { GUEST_COLUMNS } from '../components/guests/GuestRow';
import GuestSheet from '../components/guests/GuestSheet';
import { Swap } from '../components/Motion';
import ListNote from '../components/bookings/ListNote';
import CompanyList from '../components/guests/CompanyList';
import DeletedGuests from '../components/guests/DeletedGuests';
import DuplicatesPanel from '../components/guests/DuplicatesPanel';
import MergeSheet from '../components/guests/MergeSheet';
import { useApi } from '../lib/useApi';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useQueryParams } from '../lib/useQueryState';
import { tabKeys } from '../lib/tabKeys';
import { useStoredState } from '../lib/useStoredState';
import { useUrlSearch } from '../lib/useUrlSearch';
import { changedParams, csvList, toggleCsv, useSavedViews } from '../lib/viewState';
import { addDays, fmtShort, monthStart, today } from '../lib/dates';
import { useSettings } from '../components/SettingsProvider';
import { roomShade } from '../lib/colors';

const SORTS = [
  ['name', 'Name'],
  ['stays', 'Most stays'],
  ['recent', 'Latest stay'],
];
const NATURAL_DIR = { name: 'asc', stays: 'desc', recent: 'desc' };
// The whole state of the screen lives in the URL, so it survives a reload and can be saved as a named view.
//   dir '' = the natural order for that sort    sort2/dir2: the second sort    room, floor: several, separated by commas
//   from/to: stayed between these days    org: organization contains    contact: phone | email | both | any | none
//   smin/smax: how many stays    cols: the columns switched OFF, separated by commas    (row density, roomy or compact, is one choice for both lists: pulse.density)
const URL_DEFAULTS = {
  tab: 'guests', sort: 'name', dir: '', sort2: '', dir2: '', room: '', floor: '', from: '', to: '', org: '', contact: '', smin: '', smax: '', cols: '',
};
const TABS = [['guests', 'Guests'], ['companies', 'Companies'], ['deleted', 'Deleted']];
const TAB_ICONS = { guests: Users, companies: Buildings, deleted: Trash };
// The quiet letter a name is filed under, for the headings of a phone's list in name order.
const letterOf = (name = '') => { const c = name.trim().charAt(0).toUpperCase(); return /\p{L}/u.test(c) ? c : '#'; };
const CLEAR_FILTERS = { room: '', floor: '', from: '', to: '', org: '', contact: '', smin: '', smax: '' };

export default function Guests() {
  const { settings } = useSettings();
  const wide = useMediaQuery('(min-width: 1024px)');
  const small = useMediaQuery('(max-width: 767px)'); // a phone: the long search hint would be cut off
  const short = useMediaQuery('(orientation: landscape) and (max-height: 500px)'); // a phone held sideways
  const phone = small || short; // a phone has its own head: the title switches lists, one search row, one Filter button
  const narrow = useMediaQuery('(max-width: 359px)'); // too narrow for the search hint's second word
  const [values, setParams] = useQueryParams(URL_DEFAULTS);
  const { tab, sort, dir: dirParam, sort2, dir2, room, floor, from, to, org, contact, smin, smax, cols } = values;
  const { q, setQ, search, ready } = useUrlSearch();
  const [dockOpen, setDockOpen] = useStoredState('pulse.guestFiltersOpen', true, { parse: (raw) => raw !== '0', serialize: (v) => (v ? '1' : '0') });
  const [open, setOpen] = useState(null); // guest id, or 'new'
  const [newName, setNewName] = useState(''); // the name a new guest starts with (a search that found nobody)
  const [merge, setMerge] = useState(null); // { a, b } while the merge screen is open

  const direction = dirParam || NATURAL_DIR[sort] || 'asc';
  const params = new URLSearchParams({ sort, dir: direction });
  const add = (key, value) => { if (value) params.set(key, value); };
  add('q', search);
  add('room_id', room);
  add('floor', floor);
  add('from', from);
  if (to) params.set('to', addDays(to, 1)); // the last day they were here, inclusive
  add('org', org);
  add('contact', contact);
  add('stays_min', smin);
  add('stays_max', smax);
  add('sort2', sort2);
  if (sort2) add('dir2', dir2 || NATURAL_DIR[sort2] || 'asc');
  const rooms = useApi('/api/rooms');
  const list = useApi(ready ? `/api/guests?${params}` : null);
  const guests = list.data ?? [];
  const hidden = csvList(cols);
  // Roomy or compact is remembered on this device and shared by Bookings and Guests.
  const [density, setDensity] = useStoredState('pulse.density', 'roomy', { parse: (raw) => (raw === 'compact' || raw === 'roomy' ? raw : undefined) });

  // Guests that may be the same person (Z B and ZB), looked for across the whole list. Only pointed out, never merged alone.
  const dupes = useApi('/api/guests/duplicates');
  const groups = dupes.data ?? [];
  const partnerOf = (g) => groups.find((grp) => grp.guests.some((x) => x.id === g.id))?.guests.find((x) => x.id !== g.id);
  const merged = () => { setMerge(null); list.reload(); dupes.reload(); };

  const { views, loading: viewsLoading, save: saveView, remove: removeView } = useSavedViews('guests');
  const current = { ...changedParams(values, URL_DEFAULTS), ...(search ? { q: search } : {}) };
  const applyView = (view) => {
    setParams({ ...URL_DEFAULTS, ...view.params });
    setQ(view.params.q ?? '');
  };
  const resetView = () => { setParams(URL_DEFAULTS); setQ(''); };

  const roomOptions = (rooms.data ?? [])
    .filter((r) => !floor || csvList(floor).includes(String(r.number)[0]))
    .map((r) => [String(r.id), <span key={r.id} className="font-mono font-semibold">{r.number}</span>, roomShade({ number: r.number }, settings)]);
  const floorKeys = [...new Set((rooms.data ?? []).map((r) => String(r.number)[0]))].sort();
  const activeCount = [room, floor, from || to, org, contact, smin || smax].filter(Boolean).length;

  // One-tap filters beside Standard.
  const quick = [
    { key: 'regulars', label: 'Regulars', Icon: Star, on: smin === '3' && !smax, onToggle: () => setParams(smin === '3' && !smax ? { smin: '' } : { smin: '3', smax: '' }) },
    { key: 'month', label: 'Stayed this month', Icon: CalendarBlank, on: from === monthStart(today()) && to === today(), onToggle: () => setParams(from === monthStart(today()) && to === today() ? { from: '', to: '' } : { from: monthStart(today()), to: today() }) },
    { key: 'phone', label: 'Has a phone', Icon: Phone, on: contact === 'phone', onToggle: () => setParams({ contact: contact === 'phone' ? '' : 'phone' }) },
    { key: 'nocontact', label: 'No phone or email', Icon: PhoneSlash, on: contact === 'none', onToggle: () => setParams({ contact: contact === 'none' ? '' : 'none' }) },
  ];
  // The filters, as chips under the search box (see FilterBar). Each one reads and writes the same URL params as before.
  const roomNumber = (id) => (rooms.data ?? []).find((r) => String(r.id) === id)?.number ?? id;
  const words = (list) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', '));
  const CONTACT = { phone: 'Has a phone', email: 'Has an email', both: 'Phone and email', none: 'No phone or email', any: 'Any contact' };
  const staysText = smin && smax ? `${smin} to ${smax}` : smin ? `${smin} or more` : `up to ${smax}`;
  const datesText = !from && !to ? '' : from && to ? (from === to ? fmtShort(from) : `${fmtShort(from)} to ${fmtShort(to)}`) : from ? `from ${fmtShort(from)}` : `until ${fmtShort(to)}`;
  const filterFields = [
    {
      key: 'room', label: 'Stayed in', Icon: Bed, on: Boolean(room), operator: csvList(room).length > 1 ? 'is any of' : 'is', value: words(csvList(room).map(roomNumber)),
      clear: () => setParams({ room: '' }),
      render: () => <ChipGroup legend="Rooms" legendHidden options={roomOptions} value={csvList(room)} onToggle={(id) => setParams({ room: toggleCsv(room, id) })} empty="No rooms yet." />,
    },
    floorKeys.length > 1 && {
      key: 'floor', label: 'Floor', Icon: Stack, on: Boolean(floor), operator: csvList(floor).length > 1 ? 'is any of' : 'is', value: words(csvList(floor).map((f) => `Floor ${f}`)),
      chip: words(csvList(floor).map((f) => `Floor ${f}`)),
      clear: () => setParams({ floor: '' }),
      render: () => <ChipGroup legend="Floor" legendHidden options={floorKeys.map((f) => [f, `Floor ${f}`, roomShade({ number: `${f}01` }, settings)])} value={csvList(floor)} onToggle={(f) => setParams({ floor: toggleCsv(floor, f) })} />,
    },
    {
      key: 'dates', label: 'Stayed', Icon: CalendarBlank, on: Boolean(from || to), operator: 'between', value: from || to ? datesText : '',
      clear: () => setParams({ from: '', to: '' }),
      render: () => (
        <div className="grid grid-cols-2 gap-2">
          <DateField name="from" aria-label="Stayed from" placeholder="From" clearable className="text-sm" value={from} max={to || undefined} onChange={(v) => setParams({ from: v })} />
          <DateField name="to" aria-label="Stayed until" placeholder="Until" align="right" clearable className="text-sm" value={to} min={from || undefined} onChange={(v) => setParams({ to: v })} />
        </div>
      ),
    },
    {
      key: 'contact', label: 'Contact', Icon: Phone, on: Boolean(contact), operator: 'is', value: CONTACT[contact] ?? contact,
      chip: CONTACT[contact] ?? contact,
      clear: () => setParams({ contact: '' }),
      render: ({ close, inline }) => (
        <Segmented legend="Contact saved" legendHidden options={[['phone', 'Phone'], ['email', 'Email'], ['both', 'Both'], ['none', 'None']]} value={contact} onChange={(v) => { setParams({ contact: inline && v === contact ? '' : v }); close(); }} />
      ),
    },
    {
      key: 'org', label: 'Organization', Icon: Buildings, on: Boolean(org), operator: 'contains', value: org,
      clear: () => setParams({ org: '' }),
      render: ({ inline } = {}) => <input name="org" aria-label="Organization contains" className="field" value={org} onChange={(e) => setParams({ org: e.target.value })} autoComplete="off" placeholder="For example Infosys" autoFocus={!inline} />,
    },
    {
      key: 'stays', label: 'Stays', titled: true, Icon: Hash, on: Boolean(smin || smax), operator: 'is', value: smin || smax ? staysText : '',
      clear: () => setParams({ smin: '', smax: '' }),
      render: () => <NumberRange legend="Stays" icon={Hash} from={smin} to={smax} onFrom={(v) => setParams({ smin: v })} onTo={(v) => setParams({ smax: v })} unit="For example at least 3 to find regulars" />,
    },
  ].filter(Boolean);
  const look = (
    <ViewOptions
      columns={GUEST_COLUMNS}
      hidden={hidden}
      onToggleColumn={(key) => setParams({ cols: toggleCsv(cols, key) })}
      density={density}
      onDensity={(v) => setDensity(v === 'compact' ? 'compact' : 'roomy')}
    />
  );
  const sorting = {
    foldId: 'guests',
    sorts: SORTS,
    sort,
    onSort: (value) => setParams({ sort: value, dir: '' }),
    direction,
    onDirection: (value) => setParams({ dir: value }),
    sort2,
    onSort2: (value) => setParams({ sort2: value, dir2: '' }),
    direction2: dir2 || NATURAL_DIR[sort2] || 'asc',
    onDirection2: (value) => setParams({ dir2: value }),
    look,
    activeCount,
  };
  const viewsBar = <ViewsBar rows={!phone} quick={quick} views={views} loading={viewsLoading} current={current} onApply={applyView} onReset={resetView} onSave={(name) => saveView(name, current)} onDelete={removeView} />;
  const panel = (
    <FilterSortPanel
      {...sorting}
      quick={viewsBar}
    />
  );
  const summary = `${SORTS.find(([v]) => v === sort)?.[1] ?? ''}${activeCount ? `, ${activeCount} ${activeCount === 1 ? 'filter' : 'filters'}` : ''}`;

  // Until the list, the saved views and the possible duplicates are all in, the whole page is its outline, so nothing shifts as they arrive.
  const outline = tab === 'guests' && !list.error && (!ready || !list.data || viewsLoading || (dupes.loading && !dupes.data));
  const settled = useSettled('guests', tab === 'guests' && !outline);
  const listRef = useRef(null);
  useWash(listRef, guests.map((g) => [g.id, JSON.stringify(g)]));

  if (outline) {
    return <Layout title="Guests"><ListPageSkeleton title="Guests" label="Loading guests" tabs avatar phoneButton="New Guest" filterRow={<FilterChips fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} />} headed={sort === 'name' && !search} counted={Boolean(search || activeCount)} rows={8} dockHeight={447} dock={wide} gridClass={wide ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''} /></Layout>;
  }

  const newGuest = (name = '') => { setNewName(name); setOpen('new'); };
  const lettered = phone && sort === 'name' && !search;
  const searchBox = <SearchBox value={q} onChange={setQ} label="Search guests" placeholder={phone ? (narrow ? 'Search…' : 'Search guests…') : 'Search by name, initials (ZB), month, phone, email…'} />;
  const deleted = <DeletedGuests onShowGuests={() => setParams({ tab: 'guests' })} onRestored={() => { list.reload(); dupes.reload(); }} />;
  const companies = <CompanyList onNewGuest={() => newGuest()} onSearchGuests={(name) => { setParams({ tab: 'guests', org: name }); }} />;

  const duplicates = <DuplicatesPanel groups={groups} onMerge={(a, b) => setMerge({ a, b })} />;

  // What is narrowing the list, in words, for a list that comes up empty.
  const filterWords = filterFields.filter((f) => f.on).map((f) => f.chip ?? `${f.label}: ${f.value}`).join(' and ');
  const clearNarrowing = () => { if (search) setQ(''); if (filterWords) setParams(CLEAR_FILTERS); };

  const found = (
    <>
      {!phone && duplicates}

      {list.error && (
        <ListNote alert title={`Could not load guests: ${list.error.message}. Check the connection and try again.`}>
          <button type="button" className="btn" onClick={list.reload}>Try Again</button>
        </ListNote>
      )}

      {(!ready || list.loading) && !list.data && !list.error ? (
        <ListRowsSkeleton rows={6} avatar label="Loading guests…" />
      ) : list.error && !guests.length ? null : guests.length === 0 ? (
        search || filterWords ? (
          <ListNote title={search ? `No guests match “${search}”${filterWords ? ` with ${filterWords}` : ''}.` : `No guests match ${filterWords}.`}>
            <button type="button" className="btn" onClick={clearNarrowing}>{search && filterWords ? 'Clear All' : search ? 'Clear Search' : 'Clear Filters'}</button>
            {search && (
              <button type="button" className="btn btn-soft" onClick={() => newGuest(search)}>
                <Plus size={20} aria-hidden="true" /> Add Guest
              </button>
            )}
          </ListNote>
        ) : (
          <ListNote title="No Guests Yet">
            <button type="button" className="btn btn-soft" onClick={() => newGuest()}>
              <Plus size={20} aria-hidden="true" /> New Guest
            </button>
          </ListNote>
        )
      ) : (
        <>
          <p className={search || activeCount || guests.length === 100 ? `t-group ${phone ? 'py-1' : 'pt-2'}` : 'sr-only'} role="status" aria-live="polite">{search || activeCount ? 'Showing ' : ''}<RollNumber value={guests.length} /> {guests.length === 1 ? 'guest' : 'guests'}{guests.length === 100 ? ' (the first 100: narrow the search to see others)' : ''}</p>
          <ul className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface transition-opacity ${list.loading ? 'opacity-70' : ''} ${settled ? SETTLED : ''} ${phone && !(search || activeCount || guests.length === 100) ? '!mt-0' : ''}`}>
            {guests.map((g, i) => {
              const partner = partnerOf(g);
              const letter = lettered && (i === 0 || letterOf(g.name) !== letterOf(guests[i - 1].name)) ? letterOf(g.name) : null;
              return (
                <Fragment key={g.id}>
                  {letter && <li className="t-group flex h-8 items-end px-4 pb-1"><h2>{letter}</h2></li>}
                  <GuestRow g={g} index={i} phone={phone} find={search.toLowerCase()} current={open === g.id} onOpen={setOpen} hidden={hidden} density={density} duplicate={Boolean(partner)} onMerge={partner ? () => setMerge({ a: g.id, b: partner.id }) : undefined} />
                </Fragment>
              );
            })}
          </ul>
        </>
      )}
      {/* On a phone the list comes first: a possible duplicate is marked on its own rows, and this notice sits after them. */}
      {phone && guests.length > 0 && duplicates}
    </>
  );

  const sheets = (
    <>
      {open && <GuestSheet id={open} initialName={newName} row={list.data?.find((g) => g.id === open)} onClose={() => setOpen(null)} onDrop={(id) => list.mutate((all) => all.filter((g) => g.id !== id))} onChanged={() => { list.reload(); dupes.reload(); }} />}
      {merge && <MergeSheet a={merge.a} b={merge.b} onClose={() => setMerge(null)} onDone={merged} />}
    </>
  );

  // A phone: two rows of controls. The title is the list switch and may scroll away; the search row stays pinned.
  if (phone) {
    return (
      <Layout title="Guests">
        <div className="animate-fade flex min-w-0 flex-col upright:-mt-2">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <TitleSwitch options={TABS.map(([key, label]) => ({ key, label, Icon: TAB_ICONS[key] }))} value={tab} onChange={(key) => setParams({ tab: key })} />
            <button type="button" className="btn btn-soft shrink-0" onClick={() => newGuest()}>
              <Plus size={20} aria-hidden="true" /> New Guest
            </button>
          </div>
          <Swap id={tab}>
            {tab === 'deleted' && <div className="pt-2">{deleted}</div>}
            {tab === 'companies' && <div className="pt-1" ref={listRef}>{companies}</div>}
            {tab === 'guests' && (
              <>
                <div className="sticky top-[calc(3.5rem+var(--app-top))] z-20 flex gap-2 bg-canvas py-1 short:top-[calc(3rem+var(--app-top))]">
                  <div className="min-w-0 flex-1">{searchBox}</div>
                  <PhoneFilter activeCount={activeCount} onClear={() => setParams(CLEAR_FILTERS)} count={guests.length} one="Guest" many="Guests">
                    <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
                      {viewsBar}
                      <FilterSortPanel {...sorting} more={<MoreFilters fields={filterFields} />} />
                    </div>
                  </PhoneFilter>
                </div>
                <FilterChips fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} />
                <div ref={listRef} className="space-y-2">{found}</div>
              </>
            )}
          </Swap>
        </div>
        {sheets}
      </Layout>
    );
  }

  return (
    <Layout title="Guests">
      <div className={`animate-fade lg:grid lg:items-start lg:gap-4 ${wide && tab === 'guests' ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''}`}>
        <div className="flex min-w-0 flex-col gap-6 lg:h-[calc(100dvh-5.5rem-1px)]">
          {/* One header row: the title on the left; on the right the three lists (Guests, Companies, Deleted) and the one action. */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1 className="t-display">Guests</h1>
            <button type="button" className="btn btn-soft order-last w-40" onClick={() => newGuest()}>
              <Plus size={20} aria-hidden="true" /> New Guest
            </button>
            <div role="tablist" aria-label="Guests, companies or deleted guests" onKeyDown={tabKeys} className="seg ml-auto">
              {TABS.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setParams({ tab: key })} className="seg-item min-h-11 px-4 lg:min-h-9">{label}</button>
              ))}
            </div>
          </div>

          <Swap id={tab} className="flex min-h-0 flex-col gap-6 lg:flex-1">
          {tab === 'deleted' && <div className="min-h-0 lg:flex-1 lg:overflow-y-auto">{deleted}</div>}
          {tab === 'companies' && <div ref={listRef} className="min-h-0 lg:flex-1 lg:overflow-y-auto">{companies}</div>}
          {tab === 'guests' && <>
          {!wide && <FilterDock wide={false} summary={summary}>{panel}</FilterDock>}
          {/* Search and the filters that are on are one centred column that stays under the navbar while the list scrolls; the list uses the full width. */}
          <div className="sticky top-[calc(3.5rem+var(--app-top))] z-20 shrink-0 bg-canvas pb-3 pt-1 lg:static lg:pb-0">
            <div className="mx-auto w-full max-w-4xl">
              <FilterBar fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} search={searchBox} />
            </div>
          </div>
          <div ref={listRef} className="min-h-0 space-y-6 lg:flex-1 lg:overflow-y-auto">{found}</div>
          </>}
          </Swap>
        </div>

        {wide && tab === 'guests' && <FilterDock wide open={dockOpen} onToggle={setDockOpen}>{panel}</FilterDock>}
      </div>

      {sheets}
    </Layout>
  );
}

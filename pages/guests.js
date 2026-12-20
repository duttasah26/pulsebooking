import { useState } from 'react';
import DateField from '../components/DateField';
import { Bed, Buildings, CalendarBlank, Hash, Phone, Plus, Stack } from '@phosphor-icons/react';
import Layout from '../components/Layout';
import ListPageSkeleton, { ListRowsSkeleton } from '../components/ListPageSkeleton';
import FilterDock from '../components/FilterDock';
import SearchBox from '../components/SearchBox';
import ViewsBar from '../components/ViewsBar';
import FilterBar from '../components/FilterBar';
import ViewOptions from '../components/ViewOptions';
import { ChipGroup, NumberRange, Segmented } from '../components/FilterParts';
import { DOCK_GRID } from '../components/Dock';
import FilterSortPanel from '../components/bookings/FilterSortPanel';
import GuestRow, { GUEST_COLUMNS } from '../components/guests/GuestRow';
import GuestSheet from '../components/guests/GuestSheet';
import { zoomFrom } from '../components/Sheet';
import { Swap } from '../components/Motion';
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
const CLEAR_FILTERS = { room: '', floor: '', from: '', to: '', org: '', contact: '', smin: '', smax: '' };

export default function Guests() {
  const { settings } = useSettings();
  const wide = useMediaQuery('(min-width: 1024px)');
  const small = useMediaQuery('(max-width: 767px)'); // a phone: the long search hint would be cut off
  const short = useMediaQuery('(orientation: landscape) and (max-height: 500px)'); // a phone held sideways
  const phone = small || short; // only the search row stays pinned: the whole block would hide half of a phone screen
  const [values, setParams] = useQueryParams(URL_DEFAULTS);
  const { tab, sort, dir: dirParam, sort2, dir2, room, floor, from, to, org, contact, smin, smax, cols } = values;
  const { q, setQ, search, ready } = useUrlSearch();
  const [dockOpen, setDockOpen] = useStoredState('pulse.guestFiltersOpen', true, { parse: (raw) => raw !== '0', serialize: (v) => (v ? '1' : '0') });
  const [open, setOpen] = useState(null); // guest id, or 'new'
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
    { key: 'regulars', label: 'Regulars', on: smin === '3' && !smax, onToggle: () => setParams(smin === '3' && !smax ? { smin: '' } : { smin: '3', smax: '' }) },
    { key: 'month', label: 'Stayed this month', on: from === monthStart(today()) && to === today(), onToggle: () => setParams(from === monthStart(today()) && to === today() ? { from: '', to: '' } : { from: monthStart(today()), to: today() }) },
    { key: 'phone', label: 'Has a phone', on: contact === 'phone', onToggle: () => setParams({ contact: contact === 'phone' ? '' : 'phone' }) },
    { key: 'nocontact', label: 'No phone or email', on: contact === 'none', onToggle: () => setParams({ contact: contact === 'none' ? '' : 'none' }) },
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
      clear: () => setParams({ contact: '' }),
      render: ({ close }) => (
        <Segmented legend="Contact saved" legendHidden options={[['phone', 'Phone'], ['email', 'Email'], ['both', 'Both'], ['none', 'None']]} value={contact} onChange={(v) => { setParams({ contact: v }); close(); }} />
      ),
    },
    {
      key: 'org', label: 'Organization', Icon: Buildings, on: Boolean(org), operator: 'contains', value: org,
      clear: () => setParams({ org: '' }),
      render: () => <input name="org" aria-label="Organization contains" className="field" value={org} onChange={(e) => setParams({ org: e.target.value })} autoComplete="off" placeholder="For example Infosys" autoFocus />,
    },
    {
      key: 'stays', label: 'Stays', Icon: Hash, on: Boolean(smin || smax), operator: 'is', value: smin || smax ? staysText : '',
      clear: () => setParams({ smin: '', smax: '' }),
      render: () => <NumberRange legend="Stays" icon={Hash} from={smin} to={smax} onFrom={(v) => setParams({ smin: v })} onTo={(v) => setParams({ smax: v })} unit="For example at least 3 to find regulars" />,
    },
  ].filter(Boolean);
  const panel = (
    <FilterSortPanel
      foldId="guests"
      sorts={SORTS}
      sort={sort}
      onSort={(value) => setParams({ sort: value, dir: '' })}
      direction={direction}
      onDirection={(value) => setParams({ dir: value })}
      sort2={sort2}
      onSort2={(value) => setParams({ sort2: value, dir2: '' })}
      direction2={dir2 || NATURAL_DIR[sort2] || 'asc'}
      onDirection2={(value) => setParams({ dir2: value })}
      look={
        <ViewOptions
          columns={GUEST_COLUMNS}
          hidden={hidden}
          onToggleColumn={(key) => setParams({ cols: toggleCsv(cols, key) })}
          density={density}
          onDensity={(v) => setDensity(v === 'compact' ? 'compact' : 'roomy')}
        />
      }
      activeCount={activeCount}
      onClearAll={() => setParams(CLEAR_FILTERS)}
    />
  );
  const summary = `${SORTS.find(([v]) => v === sort)?.[1] ?? ''}${activeCount ? `, ${activeCount} ${activeCount === 1 ? 'filter' : 'filters'}` : ''}`;

  // Until the list and the saved views are both in, the whole page is its outline, so nothing shifts as they arrive.
  if (tab === 'guests' && !list.error && (!ready || !list.data || viewsLoading)) {
    return <Layout title="Guests"><ListPageSkeleton title="Guests" label="Loading guests" tabs avatar phoneAction={138} rows={8} chips={[119, 91, 153, 116, 155]} dockHeight={447} dock={wide} gridClass={wide ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''} /></Layout>;
  }

  return (
    <Layout title="Guests">
      <div className={`lg:grid lg:items-start lg:gap-4 ${wide && tab === 'guests' ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''}`}>
        <div className="flex min-w-0 flex-col gap-6 lg:h-[calc(100dvh-5.5rem-1px)]">
          {/* One header row: the title on the left; on the right the three lists (Guests, Companies, Deleted) and the one action. */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1 className="t-display">Guests</h1>
            {/* On a phone New Guest sits beside the title and the three lists take the next line, so nothing wraps on its own. */}
            <button type="button" className="btn btn-primary md:order-last md:w-40" onClick={() => setOpen('new')}>
              <Plus className="ico-turn" size={18} aria-hidden="true" /> New Guest
            </button>
            {small ? (
              // A phone: the three lists are one dropdown, a whole line of buttons was too many.
              <select aria-label="Show guests, companies or deleted guests" className="btn pop-btn w-full font-semibold" value={tab} onChange={(e) => setParams({ tab: e.target.value })}>
                {TABS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            ) : (
              <div role="tablist" aria-label="Guests, companies or deleted guests" onKeyDown={tabKeys} className="seg ml-auto">
                {TABS.map(([key, label]) => (
                  <button key={key} type="button" role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setParams({ tab: key })} className="seg-item min-h-11 px-4 lg:min-h-9">{label}</button>
                ))}
              </div>
            )}
          </div>

          <Swap id={tab} className="flex min-h-0 flex-col gap-6 lg:flex-1">
          {tab === 'deleted' && <div className="min-h-0 lg:flex-1 lg:overflow-y-auto"><DeletedGuests onRestored={() => { list.reload(); dupes.reload(); }} /></div>}
          {tab === 'companies' && <div className="min-h-0 lg:flex-1 lg:overflow-y-auto"><CompanyList onSearchGuests={(name) => { setParams({ tab: 'guests', org: name }); }} /></div>}
          {tab === 'guests' && <>
          {!wide && <FilterDock wide={false} summary={summary}>{panel}</FilterDock>}
          {/* Search, filters and saved views are one centred column that stays under the navbar while the list scrolls; the list uses the full width.
              On a phone only the search and its filters stay; the saved views scroll away under them. */}
          <div className="sticky top-[calc(3.5rem+var(--app-top))] z-20 shrink-0 bg-canvas pb-3 pt-1 short:top-[calc(3rem+var(--app-top))] lg:static">
            <div className="mx-auto w-full max-w-4xl space-y-3">
              <FilterBar fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} search={<SearchBox value={q} onChange={setQ} label="Search guests" placeholder={small ? 'Search guests…' : 'Search by name, initials (ZB), month, phone, email…'} />} />
              {!phone && <ViewsBar quick={quick} views={views} loading={viewsLoading} current={current} onApply={applyView} onReset={resetView} onSave={(name) => saveView(name, current)} onDelete={removeView} />}
            </div>
          </div>
          {phone && <div className="-mt-6"><ViewsBar quick={quick} views={views} loading={viewsLoading} current={current} onApply={applyView} onReset={resetView} onSave={(name) => saveView(name, current)} onDelete={removeView} /></div>}
          <div className="min-h-0 space-y-6 lg:flex-1 lg:overflow-y-auto">
          <DuplicatesPanel groups={groups} onMerge={(a, b) => setMerge({ a, b })} />

          {list.error && (
            <p role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-4 py-3 text-base text-danger">
              Could not load guests: {list.error.message}. Check the connection and try again.
              <button type="button" className="btn btn-sm" onClick={list.reload}>Retry</button>
            </p>
          )}

          {(!ready || list.loading) && !list.data ? (
            <ListRowsSkeleton rows={6} avatar label="Loading guests…" />
          ) : guests.length === 0 ? (
            <p className="rounded-lg border border-line bg-surface px-6 py-12 text-center text-base text-muted">
              {search || activeCount ? 'No guests match this search. Some filters may be on: clear them to see more.' : 'No guests yet. They are added when you create a booking.'}
            </p>
          ) : (
            <>
              <p className={search || activeCount || guests.length === 100 ? 't-group pt-2' : 'sr-only'} role="status" aria-live="polite">{search || activeCount ? 'Showing ' : ''}{guests.length} {guests.length === 1 ? 'guest' : 'guests'}{guests.length === 100 ? ' (the first 100: narrow the search to see others)' : ''}</p>
              <ul className={`animate-settle divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface transition-opacity ${list.loading ? 'opacity-70' : ''}`}>
                {guests.map((g) => {
                  const partner = partnerOf(g);
                  return <GuestRow key={g.id} g={g} onOpen={(id, el) => zoomFrom(el, () => setOpen(id))} hidden={hidden} density={density} duplicate={Boolean(partner)} onMerge={partner ? () => setMerge({ a: g.id, b: partner.id }) : undefined} />;
                })}
              </ul>
            </>
          )}
          </div>
          </>}
          </Swap>
        </div>

        {wide && tab === 'guests' && <FilterDock wide open={dockOpen} onToggle={setDockOpen}>{panel}</FilterDock>}
      </div>

      {open && <GuestSheet id={open} onClose={() => setOpen(null)} onChanged={() => { list.reload(); dupes.reload(); }} />}
      {merge && <MergeSheet a={merge.a} b={merge.b} onClose={() => setMerge(null)} onDone={merged} />}
    </Layout>
  );
}

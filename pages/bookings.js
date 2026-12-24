import { useEffect, useRef, useState } from 'react';
import { NEW_BOOKING, restoreDraft } from '../lib/newBooking';
import DateField from '../components/DateField';
import { Bed, Buildings, CalendarBlank, Hourglass, Moon, Phone, PhoneSlash, Plus, Stack, Tag } from '@phosphor-icons/react';
import { CheckInIcon, CheckOutIcon } from '../components/StayIcons';
import { useRouter } from 'next/router';
import Layout from '../components/Layout';
import ListPageSkeleton, { ListRowsSkeleton } from '../components/ListPageSkeleton';
import BookingSheet from '../components/booking/BookingSheet';
import ListNote from '../components/bookings/ListNote';
import BookingRow, { BOOKING_COLUMNS } from '../components/bookings/BookingRow';
import ViewsBar from '../components/ViewsBar';
import FilterBar from '../components/FilterBar';
import ViewOptions from '../components/ViewOptions';
import { ChipGroup, NumberRange, Segmented } from '../components/FilterParts';
import FilterSortPanel from '../components/bookings/FilterSortPanel';
import FilterDock, { FilterChips, MoreFilters, PhoneFilter } from '../components/FilterDock';
import TitleSwitch from '../components/bookings/TitleSwitch';
import { SETTLED, useSettled, useWash } from '../components/bookings/listMotion';
import RollNumber from '../components/RollNumber';
import SearchBox from '../components/SearchBox';
import { DOCK_GRID } from '../components/Dock';
import { SORTS, TABS } from '../components/bookings/bookingTabs';
import { useToast } from '../components/Toast';
import { STATUS_LABEL, STATUS_OPTIONS } from '../lib/status';
import { removeFromList } from '../components/booking/removeFromList';
import { api, useApi } from '../lib/useApi';
import { NeedGuestError, confirmHolds } from '../lib/holds';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useQueryParams } from '../lib/useQueryState';
import { useStoredState } from '../lib/useStoredState';
import { useUrlSearch } from '../lib/useUrlSearch';
import { changedParams, csvList, toggleCsv, useSavedViews } from '../lib/viewState';
import { useSettings } from '../components/SettingsProvider';
import { usePinned } from '../lib/pinned';
import { colorFor, roomShade, stayColor } from '../lib/colors';
import { addDays, diffDays, fmtMonth, fmtShort, today } from '../lib/dates';

// The whole state of the screen lives in the URL, so it survives a reload and can be saved as a named view.
//   holds '1' = show on-hold bookings too    dir '' = the filter's natural order    room, floor, status: several, separated by commas
//   sort2/dir2: the second sort    org: organization contains    contact: yes | no    nmin/nmax: nights    rby: stay | check_in | check_out with df, dt
//   group: '' = a heading for each arrival stretch when the list is in arrival order, none, guest, org, status (rows are gathered under their heading)
//   apart '1' = a stay's rooms stay on separate rows (otherwise the rooms of one stay share a row)
//   cols: the columns switched OFF, separated by commas    (row density, roomy or compact, is one choice for both lists: pulse.density)
// With the list in arrival order, a heading starts each stretch: Today, Tomorrow, this week, next week, then by month (and Last week
// or the month for what has gone). The week runs Monday to Sunday.
function arrivalGroup(checkIn) {
  const t = today();
  if (checkIn === t) return 'Today';
  if (checkIn === addDays(t, 1)) return 'Tomorrow';
  const dow = (new Date(`${t}T00:00:00`).getDay() + 6) % 7; // Monday = 0
  const weeks = Math.floor((diffDays(addDays(t, -dow), checkIn)) / 7);
  if (weeks === 0) return 'This week';
  if (weeks === 1) return 'Next week';
  if (weeks === -1) return 'Last week';
  return fmtMonth(checkIn);
}

const URL_DEFAULTS = {
  tab: 'upcoming', sort: 'check_in', dir: '', sort2: '', dir2: '', holds: '', room: '', floor: '', status: '',
  org: '', contact: '', nmin: '', nmax: '', rby: '', df: '', dt: '', cols: '', group: '', apart: '',
};
const CLEAR_FILTERS = { room: '', floor: '', status: '', org: '', contact: '', nmin: '', nmax: '', rby: '', df: '', dt: '', holds: '' };

export default function Bookings() {
  const { ids: pinnedIds } = usePinned();
  const toast = useToast();
  const router = useRouter();
  const { settings } = useSettings();
  const wide = useMediaQuery('(min-width: 1024px)');
  const small = useMediaQuery('(max-width: 767px)'); // a phone: the long search hint would be cut off
  const short = useMediaQuery('(orientation: landscape) and (max-height: 500px)'); // a phone held sideways
  const phone = small || short; // a phone has its own head: the title switches lists, one search row, one Filter button
  const narrow = useMediaQuery('(max-width: 359px)'); // too narrow for the search hint's second word

  // The filter, sort and search live in the URL, so they survive a reload and can be shared.
  const [values, setParams] = useQueryParams(URL_DEFAULTS);
  const { tab, sort, dir: dirParam, sort2, dir2, holds, room, floor, status, org, contact, nmin, nmax, rby, df, dt, cols, group: groupBy, apart } = values;
  const { q, setQ, search, ready } = useUrlSearch();
  const [dockOpen, setDockOpen] = useStoredState('pulse.filtersOpen', true, { parse: (raw) => raw !== '0', serialize: (v) => (v ? '1' : '0') });
  const [sheet, setSheet] = useState(null);

  const active = TABS.find((t) => t.key === tab) ?? TABS[0];
  const direction = dirParam || active.dir; // empty = the filter's natural order
  // On-hold bookings are tentative, so the lists leave them out unless asked (the On Hold filter is all of them).
  const holdsFilterable = active.key !== 'hold' && active.key !== 'deleted';
  const showHolds = holds === '1';
  const statusFilterable = active.key !== 'hold';
  const [from, to] = active.range?.() ?? [];

  const rooms = useApi('/api/rooms');
  let url = `/api/bookings?${active.query}`;
  const add = (key, value) => { if (value) url += `&${key}=${encodeURIComponent(value)}`; };
  if (from) { add('from', from); add('to', to); }
  add('room_id', room);
  add('floor', floor);
  if (statusFilterable) add('status', status);
  add('org', org);
  add('contact', contact);
  add('nights_min', nmin);
  add('nights_max', nmax);
  if (df || dt) { add('range_by', rby || 'stay'); add('range_from', df); add('range_to', dt); }
  if (holdsFilterable && !showHolds) url += '&holds=hide';
  add('sort', sort);
  add('dir', direction);
  add('sort2', sort2);
  if (sort2) add('dir2', dir2 || 'asc');
  add('q', search);
  const list = useApi(ready ? url : null);
  const hidden = csvList(cols);
  // Roomy or compact is remembered on this device and shared by Bookings and Guests.
  const [density, setDensity] = useStoredState('pulse.density', 'roomy', { parse: (raw) => (raw === 'compact' || raw === 'roomy' ? raw : undefined) });

  // Saved views: the params that differ from the screen's start (and the search text), kept in the database.
  const { views, loading: viewsLoading, save: saveView, remove: removeView } = useSavedViews('bookings');
  const current = { ...changedParams(values, URL_DEFAULTS), ...(search ? { q: search } : {}) };
  const applyView = (view) => {
    setParams({ ...URL_DEFAULTS, ...view.params });
    setQ(view.params.q ?? '');
  };
  const resetView = () => { setParams(URL_DEFAULTS); setQ(''); };
  // The tab bar's New Booking opens the form here. Until the rooms are in it is left unhandled, and the calendar opens it instead.
  useEffect(() => {
    const onAsk = (e) => {
      if (!rooms.data?.length) return;
      e.preventDefault();
      newBooking();
    };
    window.addEventListener(NEW_BOOKING, onAsk);
    return () => window.removeEventListener(NEW_BOOKING, onAsk);
  });

  // The rooms of one stay (same booking group, dates and status) share a row, unless asked to stay apart.
  const rows = (() => {
    const all = list.data ?? [];
    if (apart === '1') return all;
    const out = [];
    const at = new Map();
    all.forEach((b) => {
      const key = b.group_id ? `${b.group_id}|${b.check_in}|${b.check_out}|${b.status}|${b.deleted_at ? 'd' : ''}` : null;
      if (key && at.has(key)) {
        out[at.get(key)].rooms.push(b.room_number);
        out[at.get(key)].members.push(b);
      } else {
        if (key) at.set(key, out.length);
        out.push({ ...b, rooms: [b.room_number], members: [b] });
      }
    });
    return out;
  })();
  // The rows under their headings. Arrival headings follow the list's own order; the others gather a guest, a company or a status
  // together (headings in the order they first appear, rows keep the chosen sort inside each).
  const groupLabel = {
    guest: (b) => b.name || 'On hold',
    org: (b) => b.organization || 'No company',
    status: (b) => STATUS_LABEL[b.status] ?? b.status,
    arrival: (b) => arrivalGroup(b.check_in),
  };
  const groupMode = groupBy === 'none' ? null : groupBy || (sort === 'check_in' && !sort2 ? 'arrival' : null);
  // Pinned bookings (a pin button sits beside Edit in a booking's details) come first, in their own group, then the rest as the list is grouped.
  const isPinned = (b) => pinnedIds.includes(b.id) || Boolean(b.members?.some((m) => pinnedIds.includes(m.id)));
  const pinnedRows = tab === 'deleted' ? [] : rows.filter(isPinned);
  const sections = (() => {
    const rest = pinnedRows.length ? rows.filter((b) => !isPinned(b)) : rows;
    const head = pinnedRows.length ? [{ label: 'Pinned', pinned: true, items: pinnedRows }] : [];
    if (!groupMode) return [...head, ...(rest.length ? [{ label: null, items: rest }] : [])];
    const out = [...head];
    const seen = new Map();
    rest.forEach((b) => {
      const label = groupLabel[groupMode](b);
      const at = groupMode === 'arrival' ? out.length - 1 : seen.get(label) ?? -1;
      if (at >= 0 && out[at].label === label) out[at].items.push(b);
      else {
        out.push({ label, items: [b] });
        seen.set(label, out.length - 1);
      }
    });
    return out;
  })();

  const order = sections.flatMap((sec) => sec.items); // every row as it stands on screen, so only the first few arrive one by one

  // One group of the list: its heading, then its rows. The Pinned group is drawn apart (see below), the others in the one list.
  const renderSection = (sec, si) => (
          // A group is its heading over a card of its own, with clear space before the next one.
          <section key={`${si}-${sec.label}`} className="space-y-2">
            {sec.label && (
              <div className="flex items-baseline justify-between gap-3 px-4 md:px-6">
                <h3 className="t-group">{sec.label}</h3>
                {groupMode !== 'arrival' && <span className="font-mono text-[0.9375rem] leading-5 text-muted">{sec.items.length}</span>}
              </div>
            )}
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {sec.items.map((b) => (
              <BookingRow key={b.id} b={b} index={order.indexOf(b)} hidden={hidden} density={density} current={Boolean(sheet?.booking) && (sheet.booking.id === b.id || Boolean(b.members?.some((m) => m.id === sheet.booking.id)))} onOpen={(row, members) => setSheet({ mode: 'edit', booking: row, group: members?.length > 1 ? members : undefined })} onRestore={restore} onConfirm={confirmHold} onCancelHold={cancelHold} />
            ))}
            </ul>
          </section>
  );
  const pinnedSec = sections[0]?.pinned ? sections[0] : null;
  const restSections = pinnedSec ? sections.slice(1) : sections;

  // Every one-tap change shows on the list at once and the server is told after; if it refuses, the list goes back and says why.
  const drop = (ids) => list.mutate((all) => all.filter((x) => !ids.has(x.id)));
  const roomsOf = (b) => (b.members?.length ? b.members : [b]); // a row can stand for every room of one stay
  const restore = async (b) => {
    const targets = roomsOf(b);
    drop(new Set(targets.map((t) => t.id)));
    try {
      await Promise.all(targets.map((t) => api(`/api/bookings/${t.id}/restore`, { method: 'POST' })));
      toast({ message: `Restored ${b.name}`, duration: 3000, tone: 'done' });
    } catch (err) {
      toast({ message: `Could not restore: ${err.message}`, tone: 'problem' });
    }
    list.reload();
  };
  // One-click hold actions. Confirming turns every room of the hold into a booking (the hold needs a guest; otherwise its form
  // opens). Cancelling removes the hold, and Undo puts it back.
  const confirmHold = async (b) => {
    const targets = roomsOf(b);
    const ids = new Set(targets.map((t) => t.id));
    if (targets.some((t) => t.guest_id)) list.mutate((all) => (active.key === 'hold' ? all.filter((x) => !ids.has(x.id)) : all.map((x) => (ids.has(x.id) ? { ...x, status: 'confirmed' } : x))));
    try {
      await confirmHolds(targets);
      toast({ message: 'Hold confirmed', duration: 3000, tone: 'done' });
      list.reload();
    } catch (err) {
      if (err instanceof NeedGuestError) {
        setSheet({ mode: 'edit', booking: b });
        toast({ message: err.message, important: true, tone: 'problem' });
      } else {
        list.reload();
        toast({ message: err.message, tone: 'problem' });
      }
    }
  };
  const removeRows = (targets) => removeFromList({ targets, drop, reload: list.reload, toast });
  const cancelHold = (b) => removeRows(roomsOf(b));
  // The booking on the calendar: the address names the view, the days and the booking, and the calendar opens it.
  const showInCalendar = (b) => router.push({ pathname: '/', query: { view: 'timeline', date: addDays(b.check_in, -3), span: 21, open: b.id } });
  const saved = (message) => {
    list.reload();
    if (message) toast({ message, duration: 3000, tone: 'done' });
  };
  const newBooking = () => {
    if (restoreDraft()) return; // a form hidden into the New Booking button comes back
    const t = today();
    setSheet({ mode: 'create', defaults: { roomIds: [rooms.data[0].id], checkIn: t, checkOut: addDays(t, 1) } });
  };

  const shadeOf = (number) => roomShade({ number }, settings);
  const roomOptions = (rooms.data ?? [])
    .filter((r) => !floor || csvList(floor).includes(String(r.number)[0]))
    .map((r) => [String(r.id), <span key={r.id} className="font-mono font-semibold">{r.number}</span>, shadeOf(r.number)]);
  const toneOf = (c) => ({ fill: c.bg, edge: c.border });
  const floorKeys = [...new Set((rooms.data ?? []).map((r) => String(r.number)[0]))].sort();
  const activeCount = [room, floor, statusFilterable && status, org, contact, nmin || nmax, df || dt, holdsFilterable && showHolds].filter(Boolean).length;
  // One-tap filters beside Standard. Each one switches a few of the filters below on or off.
  const todayStr = today();
  const toneBg = (c) => ({ fill: c.bg, edge: c.border });
  const quick = [
    { key: 'arrive', label: 'Arriving today', Icon: CheckInIcon, on: rby === 'check_in' && df === todayStr && dt === todayStr, tone: toneBg(stayColor('checkIn', settings)), onToggle: () => setParams(rby === 'check_in' && df === todayStr && dt === todayStr ? { rby: '', df: '', dt: '' } : { rby: 'check_in', df: todayStr, dt: todayStr }) },
    { key: 'leave', label: 'Leaving today', Icon: CheckOutIcon, on: rby === 'check_out' && df === todayStr && dt === todayStr, tone: toneBg(stayColor('checkOut', settings)), onToggle: () => setParams(rby === 'check_out' && df === todayStr && dt === todayStr ? { rby: '', df: '', dt: '' } : { rby: 'check_out', df: todayStr, dt: todayStr }) },
    { key: 'house', label: 'In house', Icon: Bed, on: tab === 'current', onToggle: () => setParams({ tab: tab === 'current' ? 'upcoming' : 'current', dir: '' }) },
    { key: 'long', label: 'Long stays', Icon: Moon, on: nmin === '7' && !nmax, onToggle: () => setParams(nmin === '7' && !nmax ? { nmin: '' } : { nmin: '7', nmax: '' }) },
    { key: 'nocontact', label: 'No phone or email', Icon: PhoneSlash, on: contact === 'no', onToggle: () => setParams({ contact: contact === 'no' ? '' : 'no' }) },
  ].filter(Boolean);
  // The filters, as chips under the search box (see FilterBar). Each one reads and writes the same URL params as before.
  const roomNumber = (id) => (rooms.data ?? []).find((r) => String(r.id) === id)?.number ?? id;
  const statusLabel = (v) => (v === 'holds' ? 'On hold' : STATUS_OPTIONS.find(([x]) => x === v)?.[1] ?? v);
  const statusValues = [...csvList(status), ...(holdsFilterable && showHolds ? ['holds'] : [])];
  const words = (list) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2}` : list.join(', '));
  const nightsText = nmin && nmax ? `${nmin} to ${nmax}` : nmin ? `${nmin} or more` : `up to ${nmax}`;
  const datesText = !df && !dt ? '' : df && dt ? (df === dt ? fmtShort(df) : `${fmtShort(df)} to ${fmtShort(dt)}`) : df ? `from ${fmtShort(df)}` : `until ${fmtShort(dt)}`;
  const filterFields = [
    {
      key: 'room', label: 'Room', Icon: Bed, on: Boolean(room), operator: csvList(room).length > 1 ? 'is any of' : 'is', value: words(csvList(room).map(roomNumber)),
      clear: () => setParams({ room: '' }),
      render: () => <ChipGroup legend="Rooms" legendHidden options={roomOptions} value={csvList(room)} onToggle={(id) => setParams({ room: toggleCsv(room, id) })} empty="No rooms yet." />,
    },
    floorKeys.length > 1 && {
      key: 'floor', label: 'Floor', Icon: Stack, on: Boolean(floor), operator: csvList(floor).length > 1 ? 'is any of' : 'is', value: words(csvList(floor).map((f) => `Floor ${f}`)),
      chip: words(csvList(floor).map((f) => `Floor ${f}`)),
      clear: () => setParams({ floor: '' }),
      render: () => <ChipGroup legend="Floor" legendHidden options={floorKeys.map((f) => [f, `Floor ${f}`, shadeOf(`${f}01`)])} value={csvList(floor)} onToggle={(f) => setParams({ floor: toggleCsv(floor, f) })} />,
    },
    (statusFilterable || holdsFilterable) && {
      key: 'status', label: 'Status', Icon: Tag, on: statusValues.length > 0, operator: statusValues.length > 1 ? 'is any of' : 'is', value: words(statusValues.map(statusLabel)),
      clear: () => setParams({ status: '', holds: '' }),
      render: () => (
        <ChipGroup
          legend="Status"
          legendHidden
          options={[
            ...(statusFilterable ? STATUS_OPTIONS.filter(([v]) => v !== 'on_hold').map(([v, l]) => [v, l, toneOf(colorFor({ status: v }, settings))]) : []),
            ...(holdsFilterable ? [['holds', 'On hold', toneOf(colorFor({ status: 'on_hold' }, settings))]] : []),
          ]}
          value={statusValues}
          onToggle={(v) => (v === 'holds' ? setParams({ holds: showHolds ? '' : '1' }) : setParams({ status: toggleCsv(status, v) }))}
        />
      ),
    },
    {
      key: 'org', label: 'Organization', Icon: Buildings, on: Boolean(org), operator: 'contains', value: org,
      clear: () => setParams({ org: '' }),
      render: ({ inline } = {}) => <input name="org" aria-label="Organization contains" className="field" value={org} onChange={(e) => setParams({ org: e.target.value })} autoComplete="off" placeholder="For example Infosys" autoFocus={!inline} />,
    },
    {
      key: 'contact', label: 'Contact', Icon: Phone, on: Boolean(contact), operator: 'is', value: contact === 'yes' ? 'Has contact' : 'None saved',
      clear: () => setParams({ contact: '' }),
      render: ({ close, inline }) => (
        <Segmented legend="Contact" legendHidden options={[['yes', 'Has contact'], ['no', 'None saved']]} value={contact} onChange={(v) => { setParams({ contact: inline && v === contact ? '' : v }); close(); }} />
      ),
    },
    {
      key: 'dates', label: rby === 'check_in' ? 'Arriving' : rby === 'check_out' ? 'Leaving' : 'Dates', Icon: CalendarBlank, on: Boolean(df || dt), operator: rby ? 'on' : 'staying', value: df || dt ? datesText : '',
      clear: () => setParams({ rby: '', df: '', dt: '' }),
      render: () => (
        <div className="space-y-3">
          <Segmented
            legend="Dates"
            legendHidden
            options={[['', 'Staying'], ['check_in', 'Arriving', toneOf(stayColor('checkIn', settings))], ['check_out', 'Leaving', toneOf(stayColor('checkOut', settings))]]}
            value={rby}
            onChange={(v) => setParams({ rby: v })}
          />
          <div className="grid grid-cols-2 gap-2">
            <DateField name="df" aria-label="From date" placeholder="From" clearable className="text-sm" value={df} max={dt || undefined} onChange={(v) => setParams({ df: v })} />
            <DateField name="dt" aria-label="Until date" placeholder="Until" align="right" clearable className="text-sm" value={dt} min={df || undefined} onChange={(v) => setParams({ dt: v })} />
          </div>
        </div>
      ),
    },
    {
      key: 'nights', label: 'Nights', titled: true, Icon: Hourglass, on: Boolean(nmin || nmax), operator: 'is', value: nmin || nmax ? nightsText : '',
      clear: () => setParams({ nmin: '', nmax: '' }),
      render: () => <NumberRange legend="Nights" icon={Hourglass} from={nmin} to={nmax} onFrom={(v) => setParams({ nmin: v })} onTo={(v) => setParams({ nmax: v })} unit="How long the stay is" />,
    },
  ].filter(Boolean);
  const look = (
    <ViewOptions
      columns={BOOKING_COLUMNS}
      hidden={hidden}
      onToggleColumn={(key) => setParams({ cols: toggleCsv(cols, key) })}
      group={groupBy}
      onGroup={(v) => setParams({ group: v })}
      apart={apart}
      onApart={(v) => setParams({ apart: v })}
      density={density}
      onDensity={(v) => setDensity(v === 'compact' ? 'compact' : 'roomy')}
    />
  );
  const sorting = {
    foldId: 'bookings',
    sorts: SORTS,
    sort,
    onSort: (value) => setParams({ sort: value }),
    direction,
    onDirection: (value) => setParams({ dir: value }),
    sort2,
    onSort2: (value) => setParams({ sort2: value, dir2: '' }),
    direction2: dir2 || 'asc',
    onDirection2: (value) => setParams({ dir2: value }),
    look,
    activeCount,
  };
  const chooseList = (key) => setParams({ tab: key, dir: '' });
  // In the panel, In house is left out: the Show list right above the quick filters has it.
  const viewsBar = <ViewsBar rows={!phone} quick={!phone ? quick.filter((f) => f.key !== 'house') : quick} views={views} loading={viewsLoading} current={current} onApply={applyView} onReset={resetView} onSave={(name) => saveView(name, current)} onDelete={removeView} />;
  const panel = <FilterSortPanel {...sorting} quick={viewsBar} filters={TABS} filter={active.key} onFilter={chooseList} />;
  const summary = `${active.label}${activeCount ? `, ${activeCount} ${activeCount === 1 ? 'filter' : 'filters'}` : ''}, ${SORTS.find(([v]) => v === sort)?.[1] ?? ''}`;

  // Until the list and the saved views are both in, the whole page is its outline, so nothing shifts as they arrive.
  const outline = !list.error && (!ready || !list.data || viewsLoading);
  const settled = useSettled('bookings', !outline);
  const listRef = useRef(null);
  useWash(listRef, order.map((b) => [b.id, JSON.stringify(b)]));

  const headed = Boolean(groupMode) || (tab !== 'deleted' && pinnedIds.length > 0);

  if (outline) {
    return <Layout title="Bookings"><ListPageSkeleton title="Bookings" phoneTitle={active.label} label="Loading bookings" filterRow={<FilterChips fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} />} headed={headed} counted={Boolean(search || activeCount)} groups={headed ? [1, 2, 2, 2] : undefined} dock={wide} gridClass={wide ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''} /></Layout>;
  }

  const searchBox = <SearchBox value={q} onChange={setQ} label="Search guest, organization or label" placeholder={phone ? (narrow ? 'Search…' : 'Search bookings…') : 'Search by name, initials (ZB) or month…'} />;
  const newButton = (
    <button type="button" className="btn btn-primary shrink-0 sm:w-40" disabled={!rooms.data?.length} onClick={newBooking}>
      <Plus size={20} aria-hidden="true" /> New Booking
    </button>
  );
  const counted = Boolean(search || activeCount);
  // What is narrowing the list, in words, for a list that comes up empty.
  const filterWords = filterFields.filter((f) => f.on).map((f) => f.chip ?? `${f.label}: ${f.value}`).join(' and ');
  const clearNarrowing = () => { if (search) setQ(''); if (filterWords) setParams(CLEAR_FILTERS); };

  const found = (
    <>
      {list.error && (
        <ListNote alert title={`Could not load bookings: ${list.error.message}. Check the connection and try again.`}>
          <button type="button" className="btn" onClick={list.reload}>Try Again</button>
        </ListNote>
      )}

      {(!ready || list.loading) && !list.data && !list.error ? (
        <ListRowsSkeleton rows={6} label="Loading bookings…" />
      ) : list.error && !rows.length ? null : rows.length === 0 ? (
        search || filterWords ? (
          <ListNote title={search ? `Nothing in ${active.label} matches “${search}”${filterWords ? ` with ${filterWords}` : ''}.` : `Nothing in ${active.label} matches ${filterWords}.`}>
            <button type="button" className="btn" onClick={clearNarrowing}>{search && filterWords ? 'Clear All' : search ? 'Clear Search' : 'Clear Filters'}</button>
            {search && tab !== 'all' && <button type="button" className="btn btn-soft" onClick={() => setParams({ tab: 'all' })}>Search All</button>}
          </ListNote>
        ) : (
          <ListNote title={active.empty}>
            {active.key === 'all' ? (
              <button type="button" className="btn btn-soft" disabled={!rooms.data?.length} onClick={newBooking}>
                <Plus size={20} aria-hidden="true" /> New Booking
              </button>
            ) : (
              <button type="button" className="btn btn-soft" onClick={() => chooseList('all')}>See All Bookings</button>
            )}
          </ListNote>
        )
      ) : (
        <>
        {/* The count is shown only when a search or filter narrowed the list (it says how many matched); otherwise screen readers still hear it. */}
        <p className={counted ? `t-group ${phone ? 'py-1' : 'pt-2'}` : 'sr-only'} role="status" aria-live="polite">{counted ? 'Showing ' : ''}<RollNumber value={rows.length} /> {rows.length === 1 ? 'booking' : 'bookings'}</p>
        {pinnedSec && (
          // The pinned bookings stay at the top of the scrolling list while everything else scrolls under them (its own scroll if there are many).
          <div className={`bg-canvas ${phone ? `pb-1 ${counted ? '' : '!mt-0'}` : 'sticky top-0 z-10 pb-3'}`}>
            <div className={`overflow-y-auto ${phone ? '' : 'max-h-72'} ${settled ? SETTLED : ''}`}>
              {renderSection(pinnedSec, -1)}
            </div>
          </div>
        )}
        <div className={`space-y-6 transition-opacity ${list.loading ? 'opacity-70' : ''} ${settled ? SETTLED : ''} ${phone && !counted && !pinnedSec && !headed ? '!mt-0' : phone && headed && !pinnedSec ? '!mt-4' : ''}`}>
          {restSections.map(renderSection)}
        </div>
        </>
      )}
    </>
  );

  const sheets = sheet && (
    <BookingSheet
      key={sheet.mode + (sheet.booking?.id ?? 'new')}
      {...sheet}
      rooms={rooms.data ?? []}
      onClose={() => setSheet(null)}
      onSaved={saved}
      onRemove={removeRows}
      onShowInCalendar={showInCalendar}
      onConfirm={(b) => { setSheet(null); confirmHold(b); }}
    />
  );

  // A phone: two rows of controls. The title is the list switch and may scroll away; the search row stays pinned. Upright, New Booking
  // is the tab bar's button; sideways there is no tab bar, so it sits beside the title.
  if (phone) {
    return (
      <Layout title="Bookings">
        <div className="animate-fade flex min-w-0 flex-col upright:-mt-2">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <TitleSwitch name="Bookings" options={TABS} value={active.key} onChange={chooseList} splitAt={4} />
            {short && newButton}
          </div>
          <div className="sticky top-[calc(3.5rem+var(--app-top))] z-20 flex gap-2 bg-canvas py-1 short:top-[calc(3rem+var(--app-top))]">
            <div className="min-w-0 flex-1">{searchBox}</div>
            <PhoneFilter activeCount={activeCount} onClear={() => setParams(CLEAR_FILTERS)} count={rows.length} one="Booking" many="Bookings">
              <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
                {viewsBar}
                <FilterSortPanel {...sorting} more={<MoreFilters fields={filterFields} />} />
              </div>
            </PhoneFilter>
          </div>
          <FilterChips fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} />
          <div ref={listRef} className="space-y-2">{found}</div>
        </div>
        {sheets}
      </Layout>
    );
  }

  return (
    <Layout title="Bookings">
      <div className={`animate-fade lg:grid lg:items-start lg:gap-4 ${wide ? (dockOpen ? DOCK_GRID.narrow.open : DOCK_GRID.narrow.folded) : ''}`}>
        <div className="flex min-w-0 flex-col gap-6 lg:h-[calc(100dvh-5.5rem-1px)]">
          <div className="flex items-center justify-between gap-3">
            <h1 className="t-display">Bookings</h1>
            {newButton}
          </div>

          {!wide && <FilterDock wide={false} summary={summary}>{panel}</FilterDock>}
          {/* Search and the filters that are on are one centred column that stays under the navbar while the list scrolls; the list uses the full width. */}
          <div className="sticky top-[calc(3.5rem+var(--app-top))] z-20 shrink-0 bg-canvas pb-3 pt-1 lg:static lg:pb-0">
            <div className="mx-auto w-full max-w-4xl">
              <FilterBar fields={filterFields} onClearAll={() => setParams(CLEAR_FILTERS)} search={searchBox} />
            </div>
          </div>

          <div ref={listRef} className="min-h-0 space-y-6 lg:flex-1 lg:overflow-y-auto">{found}</div>
        </div>

        {wide && <FilterDock wide open={dockOpen} onToggle={setDockOpen}>{panel}</FilterDock>}
      </div>

      {sheets}
    </Layout>
  );
}

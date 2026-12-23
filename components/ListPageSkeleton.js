import { CaretDown } from '@phosphor-icons/react';

// The Bookings and Guests pages in outline, shown until the list and the saved views are both in, so the page appears once, complete, and nothing
// shifts as pieces arrive. It has the same frame as the real page, to the pixel: the title and its button, the search and Filter, the quick
// filters (their real widths), and the list as one bordered card of rows with the same height as a real row.
//   title: the page title (real text: it never changes)    tabs: the Guests page's three lists    action: width of the main button
//   chips: widths of the quick filters    groups: for a list in groups, the rows in each ([2, 1, 3] = three groups)    rows: for a flat list, how many
//   avatar: a row starts with a round initials badge (guests) instead of a small status circle (bookings)
//   gridClass: the page's own grid (with the filter panel's column when it is docked)    dock / dockHeight: draw the filter panel's place
function Block({ className = '', i = 0, style }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} style={style} />;
}

// One row of the list: the same 77px as a booking or guest row, with the shapes of what is in it.
export function RowSkeleton({ i = 0, avatar = false }) {
  return (
    <li aria-hidden="true" className="flex h-[77px] items-center gap-3 px-4">
      {avatar ? <Block className="size-10 shrink-0 rounded-full" i={i} /> : <Block className="size-5 shrink-0 rounded-full" i={i} />}
      <div className="min-w-0 flex-1 space-y-2">
        <Block className="h-4 w-40 max-w-full rounded-md" i={i} />
        <div className="flex items-center gap-3">
          {!avatar && <Block className="h-6 w-11 rounded-md" i={i} />}
          <Block className={`h-4 max-w-full rounded-md ${avatar ? 'w-28' : 'w-72'}`} i={i + 1} />
        </div>
      </div>
      {avatar && (
        <div className="hidden space-y-2 sm:block">
          <Block className="ml-auto h-4 w-12 rounded-md" i={i} />
          <Block className="h-4 w-32 rounded-md" i={i + 1} />
        </div>
      )}
      <Block className="size-4 shrink-0 rounded-sm" i={i} />
    </li>
  );
}

// A phone's guest row: 72px and its line.
function PhoneGuestRow({ i }) {
  return (
    <li aria-hidden="true" className="flex h-[73px] items-center gap-3 px-4">
      <Block className="size-11 shrink-0 rounded-md" i={i} />
      <div className="min-w-0 flex-1 space-y-2">
        <Block className="h-4 w-32 max-w-full rounded-md" i={i} />
        <Block className="h-4 w-24 rounded-md" i={i + 1} />
      </div>
      <Block className="h-4 w-12 shrink-0 rounded-sm" i={i} />
    </li>
  );
}

// A phone's booking row: the room's chip, the name, then the dates and counts, and the status tick.
function PhoneBookingRow({ i }) {
  return (
    <li aria-hidden="true" className="flex h-[65px] items-center gap-3 px-4">
      <Block className="h-8 w-[52px] shrink-0 rounded-sm" i={i} />
      <div className="min-w-0 flex-1 space-y-2">
        <Block className="h-4 w-40 max-w-full rounded-md" i={i} />
        <Block className="h-4 w-48 max-w-full rounded-md" i={i + 1} />
      </div>
      <Block className="size-6 shrink-0 rounded-sm" i={i} />
    </li>
  );
}

// The list's card of rows, for the page's own loading state (the page is there and the list is on its way).
export function ListRowsSkeleton({ rows = 6, avatar = false, label }) {
  const card = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface';
  const list = (row, show = '') => (
    <ul aria-busy="true" aria-label={label} className={`${card} ${show}`}>
      {Array.from({ length: rows }, (_, i) => row(i))}
    </ul>
  );
  if (avatar) return list((i) => <RowSkeleton key={i} i={i} avatar />);
  // A phone's booking rows have their own shape (see BookingRow).
  return (
    <>
      {list((i) => <RowSkeleton key={i} i={i} />, 'max-sm:hidden short:hidden')}
      {list((i) => <PhoneBookingRow key={i} i={i} />, 'hidden max-sm:block short:!block')}
    </>
  );
}

//   filterHeight: the Filter & Sort card's height above the search on a tablet (its summary wraps, so Bookings is taller than Guests)
//   phoneTitle: the list's name in a phone's title    phoneButton: the words of the button beside it (Guests)
//   filterRow: the chips of the filters already on (the real ones, so they wrap as they will)    counted: the line that says how many matched
//   headed: the phone's list has headings (letters for guests, date groups for bookings)
// Below the desktop width a tablet also has the Filter & Sort card. A phone has two rows of controls: the title (the list switch) and
// the search beside Filter, then rows 73px (guests) or 65px (bookings) high, border included.
export default function ListPageSkeleton({ title, phoneTitle = title, phoneButton, filterRow = null, headed = true, counted = false, label, tabs = false, action = 160, chips = [119, 150, 148, 88, 104, 155], groups, rows = 6, avatar = false, gridClass = '', dock = false, dockHeight = 691, filterHeight = 49 }) {
  return (
    <div aria-busy="true" aria-label={label}>
      {/* A phone, upright or sideways. Chosen by CSS, so it is right from the first paint. */}
      <div className="hidden flex-col max-md:flex short:flex upright:-mt-2">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h1 className="t-display flex min-w-0 items-center gap-2">
            <span className="truncate">{phoneTitle}</span>
            <CaretDown size={24} weight="bold" aria-hidden="true" className="shrink-0 text-muted" />
          </h1>
          {phoneButton ? <Block className="h-tap w-[138px] shrink-0 rounded-lg" i={1} /> : <Block className="hidden h-tap w-40 shrink-0 rounded-lg short:block" i={1} />}
        </div>
        <div className="flex gap-2 py-1"><Block className="h-12 min-w-0 flex-1 rounded-lg" /><Block className="h-12 w-[89px] rounded-lg" i={1} /></div>
        {filterRow}
        {counted && <div className="py-1"><Block className="h-5 w-32 rounded-md" i={1} /></div>}
        <ul className={`divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface ${counted ? 'mt-2' : ''}`}>
          {!headed
            ? Array.from({ length: rows }, (_, r) => (avatar ? <PhoneGuestRow key={r} i={r} /> : <PhoneBookingRow key={r} i={r} />))
            : avatar
            ? [3, 2, 3].flatMap((n, g) => [
              <li key={`h${g}`} aria-hidden="true" className="flex h-8 items-end px-4 pb-1"><Block className="h-4 w-4 rounded-sm" i={g} /></li>,
              ...Array.from({ length: n }, (_, r) => <PhoneGuestRow key={`${g}-${r}`} i={g + r} />),
            ])
            : (groups ?? [rows]).flatMap((n, g) => [
              <li key={`h${g}`} aria-hidden="true" className="flex h-[29px] items-center px-4"><Block className="h-4 w-20 rounded-sm" i={g} /></li>,
              ...Array.from({ length: n }, (_, r) => <PhoneBookingRow key={`${g}-${r}`} i={g + r} />),
            ])}
        </ul>
      </div>

      <div className={`max-md:hidden short:hidden lg:grid lg:items-start lg:gap-4 ${gridClass}`}>
        <div className="flex min-w-0 flex-col gap-6 lg:h-[calc(100dvh-5.5rem-1px)]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <h1 className="t-display">{title}</h1>
            <div className="flex items-center gap-3">
              {tabs && <Block className="h-12 w-[278px] rounded-lg lg:h-10" />}
              <Block className="h-tap rounded-lg lg:h-10" i={1} style={{ width: action }} />
            </div>
          </div>
          <Block className="shrink-0 rounded-lg lg:hidden" i={1} style={{ height: filterHeight }} />
          <div className="shrink-0 pb-3 pt-1">
            <div className="mx-auto w-full max-w-4xl">
              <div className="flex gap-2"><Block className="h-12 min-w-0 flex-1 rounded-lg lg:h-11" /><Block className="h-12 w-40 rounded-lg lg:h-11" i={1} /></div>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-2 py-1">
                  {chips.map((w, i) => <Block key={i} className="h-tap rounded-lg lg:h-10" i={i} style={{ width: w }} />)}
                </div>
              </div>
            </div>
          </div>
          <div className="min-h-0 overflow-hidden lg:flex-1 lg:overflow-y-auto">
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {groups
                ? groups.map((n, g) => (
                  <li key={g} aria-hidden="true" className="divide-y divide-line">
                    <div className="flex h-[37px] items-center justify-between bg-surface-2 px-4 md:px-6"><Block className="h-4 w-20 rounded-md" i={g} /><Block className="h-4 w-4 rounded-md" i={g} /></div>
                    <ul className="divide-y divide-line">{Array.from({ length: n }, (_, r) => <RowSkeleton key={r} i={g + r} avatar={avatar} />)}</ul>
                  </li>
                ))
                : Array.from({ length: rows }, (_, r) => <RowSkeleton key={r} i={r} avatar={avatar} />)}
            </ul>
          </div>
        </div>
        {dock && <Block className="hidden rounded-lg lg:block" i={2} style={{ height: `min(${dockHeight}px, calc(100dvh - 100px))`, marginTop: 3 }} />}
      </div>
    </div>
  );
}

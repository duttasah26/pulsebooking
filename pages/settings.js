import { useEffect, useState } from 'react';
import { Bed, CalendarBlank, Clock, Palette, SignIn, SignOut, SlidersHorizontal, TextAa, UserCircle } from '@phosphor-icons/react';
import Layout from '../components/Layout';
import TimeSelect from '../components/TimeSelect';
import ColorPicker from '../components/booking/ColorPicker';
import { Segmented } from '../components/FilterParts';
import AccountPanel from '../components/settings/AccountPanel';
import { useSettings } from '../components/SettingsProvider';
import { useToast } from '../components/Toast';
import { floorLabel, floorOf } from '../components/calendar/floors';
import Switch from '../components/Switch';
import { STATUS_SWATCHES, roomShade, statusColor, stayColor } from '../lib/colors';
import { api, useApi } from '../lib/useApi';
import { useQueryState } from '../lib/useQueryState';
import { tabKeys } from '../lib/tabKeys';
import { OVERVIEW_PARTS, useFirstView, useOverviewParts, useRowSize, useShowDone } from '../lib/devicePrefs';
import { THEMES, useTheme } from '../lib/theme';

/*
  Settings, in tabs. On a wide screen the tabs are listed on the left; on a phone they are a row of buttons under the header.
  Each tab is its own screen, and the tab you are on is in the address (?tab=account), so it survives a reload:
    Look and feel   the text size of this device, and the colours
    Calendar        how the calendar opens and looks on this device, and the Overview page
    Bookings        usual times and automatic check-out
    Calendar        what it opens with
    Rooms           which rooms are on
    Account         who you are, Sign Out and changing your password (it used to be a separate page in the header)
  Every change saves by itself: colours, times and calendar choices are shared by everyone; the text size is for this device
  only (and the page says which is which, on each group).
*/
const STATUSES = [
  { key: 'confirmed', label: 'Confirmed Bookings' },
  { key: 'on_hold', label: 'On-hold Bookings' },
];
const STAY_ROWS = [
  { key: 'checkIn', label: 'Check-in Day', sample: 'Check-in' },
  { key: 'checkOut', label: 'Check-out Day', sample: 'Check-out' },
];
const TABS = [
  { id: 'look', label: 'Look and feel', short: 'Look', Icon: Palette },
  { id: 'calendar', label: 'Calendar', Icon: CalendarBlank },
  { id: 'bookings', label: 'Bookings', Icon: Clock },
  { id: 'rooms', label: 'Rooms', Icon: Bed },
  { id: 'account', label: 'Account', Icon: UserCircle },
];

// One group of settings: a clear heading, who it applies to, and the settings under it.
function Group({ id, icon: Icon, title, scope, hint, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32 space-y-6 rounded-lg border border-line bg-surface p-3 sm:p-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id={`${id}-title`} className="t-title font-semibold">{title}</h2>
          {scope && <span className="badge">{scope}</span>}
        </div>
        {hint && <p className="t-footnote">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

// One setting: its name and what it does, with the control below.
function Setting({ label, hint, children }) {
  return (
    <div className="space-y-3 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div>
        <p className="t-headline">{label}</p>
        {hint && <p className="t-footnote">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

// An on or off switch, large enough to hit with a thumb.
function SwitchRow({ label, hint, checked, onChange }) {
  return (
    <label className="flex min-h-bar cursor-pointer items-center gap-4 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <span className="min-w-0 flex-1">
        <span className="t-headline block">{label}</span>
        {hint && <span className="t-footnote block">{hint}</span>}
      </span>
      <Switch icons checked={checked} onChange={onChange} />
      <span className="w-8 shrink-0 text-base font-semibold" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
    </label>
  );
}

// The sample of a colour next to its picker.
function Row({ sample, children }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[7.5rem_1fr]">
      <div>{sample}</div>
      {children}
    </div>
  );
}

export default function Settings() {
  const { settings, save, textSize, setTextSize } = useSettings();
  const [firstView, setFirstView] = useFirstView();
  const [rowSize, setRowSize] = useRowSize();
  const [showDone, setShowDone] = useShowDone();
  const [overview, setOverview] = useOverviewParts();
  const [theme, setTheme] = useTheme();
  const toast = useToast();
  const rooms = useApi('/api/rooms?all=1');
  const [saved, setSaved] = useState('');
  const [tabParam, setTab] = useQueryState('tab', 'look');
  const tab = TABS.some((t) => t.id === tabParam) ? tabParam : 'look';
  // On a phone the tabs are a slim column at the left (icon over a short word), so nothing scrolls sideways.

  // Every change saves by itself and says so.
  const apply = async (change, said = 'Saved') => {
    setSaved('Saving…');
    try {
      await save(change);
      setSaved(said);
    } catch (err) {
      setSaved('');
      toast({ message: `Could not save: ${err.message}`, important: true });
    }
  };

  const roomList = rooms.data ?? [];
  const floors = [...new Set(['1', '2', '3', ...roomList.map(floorOf)])].sort();

  // The switch moves at once; it goes back if saving fails.
  const [act, setAct] = useState({});
  // Drop a local choice once the reloaded list agrees with it.
  useEffect(() => {
    setAct((a) => {
      const keep = Object.entries(a).filter(([id, v]) => roomList.find((r) => String(r.id) === id)?.active !== v);
      return keep.length === Object.keys(a).length ? a : Object.fromEntries(keep);
    });
  }, [roomList]);
  const setActive = async (room, active) => {
    setAct((a) => ({ ...a, [room.id]: active }));
    setSaved('Saving…');
    try {
      await api(`/api/rooms/${room.id}`, { method: 'PATCH', body: { active } });
      rooms.reload();
      setSaved('Saved');
    } catch (err) {
      setAct((a) => { const { [room.id]: _, ...rest } = a; return rest; });
      setSaved('');
      toast({ message: err.message });
    }
  };
  const resetColours = () => apply(
    { floorColors: Object.fromEntries(floors.map((f) => [f, null])), statusColors: { confirmed: null, on_hold: null }, stayColors: { checkIn: null, checkOut: null } },
    'Colours put back to the standard ones',
  );

  return (
    <Layout title="Settings">
      <div className="max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="t-display">Settings</h1>
          <p role="status" aria-live="polite" className="min-h-6 text-base font-semibold text-accent-text">{saved}</p>
        </div>

        <div className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-2 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3 lg:mt-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
          <div
            role="tablist"
            aria-label="Settings"
            onKeyDown={tabKeys}
            className="sticky top-[calc(4.5rem+var(--app-top))] z-20 flex flex-col gap-1 short:top-[calc(3.5rem+var(--app-top))] lg:top-16"
          >
            {TABS.map(({ id, label, short, Icon }) => {
              const on = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`tab-${id}`}
                  aria-selected={on}
                  tabIndex={on ? 0 : -1}
                  aria-controls="settings-panel"
                  onClick={() => { setTab(id); setSaved(''); }}
                  className={`btn min-w-0 flex-col gap-0.5 px-1 py-2 text-sm leading-4 lg:shrink-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0 lg:text-[0.9375rem] ${on ? 'btn-on' : 'btn-quiet'}`}
                >
                  <Icon size={18} weight={on ? 'fill' : 'bold'} aria-hidden="true" className="shrink-0" />
                  {short ? <><span className="lg:hidden">{short}</span><span className="hidden lg:inline">{label}</span></> : label}
                </button>
              );
            })}
          </div>

          <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-8">
            {tab === 'look' && (
              <>
            {/* On an upright phone this is the only place to change it: the header there gives the moon button's room to the search. */}
            <Group id="theme" icon={Palette} title="Theme" scope="This device only" hint="System follows the light or dark setting of this phone or computer.">
              <Segmented
                legend="Theme"
                legendHidden
                min="3.25rem"
                options={THEMES}
                value={theme}
                onChange={(v) => { setTheme(v); setSaved('Theme changed on this device'); }}
              />
            </Group>

            <Group id="looks" icon={TextAa} title="Text size" scope="This device only" hint="Bigger words in the app on this device only.">
              <Segmented
                legend="Text size"
                legendHidden
                min="3.25rem"
                options={[['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']]}
                value={textSize}
                onChange={(v) => { setTextSize(v); setSaved('Text size changed on this device'); }}
              />
              <p className="rounded-lg bg-surface-2 p-4 text-base leading-relaxed">
                Room 101 is free from Sat 10 Oct to Sun 11 Oct. Tap a day to see who is arriving and leaving.
              </p>
            </Group>

            <Group id="colours" icon={Palette} title="Colours" scope="Everyone" hint="Colours used on the calendar and in lists.">
              <Setting label="Floors" hint="Rooms on a floor share one colour. The first digit of a room number is its floor.">
                <div className="space-y-4">
                  {floors.map((f) => {
                    const tone = roomShade({ number: f }, settings);
                    return (
                      <Row
                        key={f}
                        sample={
                          <span className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border px-3 font-mono text-[0.9375rem] font-semibold" style={{ backgroundColor: tone.fill, borderColor: tone.edge }}>
                            {f}01
                          </span>
                        }
                      >
                        <ColorPicker id={`floor-${f}`} label={floorLabel(f)} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.floorColors[f] ?? null} onChange={(color) => apply({ floorColors: { [f]: color } })} />
                      </Row>
                    );
                  })}
                </div>
              </Setting>

              <Setting label="Bookings" hint="Used when a booking and its guest have no colour.">
                <div className="space-y-4">
                  {STATUSES.map(({ key, label }) => {
                    const tone = statusColor(key, settings);
                    return (
                      <Row
                        key={key}
                        sample={
                          <span className={`inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border px-3 text-[0.9375rem] font-medium ${key === 'on_hold' ? 'border-dashed' : ''}`} style={{ backgroundColor: tone.bg, borderColor: tone.border }}>
                            {key === 'on_hold' ? 'On hold' : 'Confirmed'}
                          </span>
                        }
                      >
                        <ColorPicker id={`status-${key}`} label={label} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.statusColors[key] ?? null} onChange={(color) => apply({ statusColors: { [key]: color } })} />
                      </Row>
                    );
                  })}
                </div>
              </Setting>

              <Setting label="First and last day of a stay" hint="Shown in the date picker and the Arriving and Leaving filters.">
                <div className="space-y-4">
                  {STAY_ROWS.map(({ key, label, sample }) => {
                    const tone = stayColor(key, settings);
                    return (
                      <Row
                        key={key}
                        sample={
                          <span className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border-2 px-3 text-[0.9375rem] font-semibold" style={{ backgroundColor: tone.bg, borderColor: tone.border }}>
                            {sample}
                          </span>
                        }
                      >
                        <ColorPicker id={`stay-${key}`} label={label} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.stayColors?.[key] ?? null} onChange={(color) => apply({ stayColors: { [key]: color } })} />
                      </Row>
                    );
                  })}
                </div>
              </Setting>

              <button type="button" className="btn" onClick={resetColours}>
                Reset All Colours
              </button>
            </Group>

              </>
            )}

            {tab === 'calendar' && (
              <>
                <Group id="calendar" icon={CalendarBlank} title="Calendar" scope="This device only" hint="How the calendar opens and looks.">
                  <Setting label="First view" hint="What the calendar shows first, on the current month.">
                    <Segmented
                      legend="First view"
                      legendHidden
                      min="3.25rem"
                      options={[['timeline', 'Timeline'], ['month', 'Month']]}
                      value={firstView}
                      onChange={(v) => { setFirstView(v); setSaved('First view changed on this device'); }}
                    />
                  </Setting>
                  <Setting label="Row size" hint="Roomy makes rows taller, so rooms may need scrolling.">
                    <Segmented
                      legend="Row size"
                      legendHidden
                      min="3.25rem"
                      options={[['standard', 'Standard'], ['roomy', 'Roomy']]}
                      value={rowSize}
                      onChange={(v) => { setRowSize(v); setSaved('Row size changed on this device'); }}
                    />
                  </Setting>
                  <SwitchRow
                    label="Show checked-out stays"
                    hint="Also in the calendar toolbar."
                    checked={showDone}
                    onChange={(on) => { setShowDone(on); setSaved(on ? 'Checked-out stays are shown' : 'Checked-out stays are hidden'); }}
                  />
                </Group>

                <Group id="overview" icon={SlidersHorizontal} title="Overview" scope="This device only" hint="What the Overview page shows.">
                  {OVERVIEW_PARTS.map(([key, label]) => (
                    <SwitchRow
                      key={key}
                      label={label}
                      checked={overview[key] !== false}
                      onChange={(on) => { setOverview({ ...overview, [key]: on }); setSaved('Overview changed on this device'); }}
                    />
                  ))}
                </Group>
              </>
            )}

            {tab === 'bookings' && (
            <Group id="bookings" icon={Clock} title="Bookings" scope="Everyone" hint="How new bookings start, and what the app does by itself.">
              <Setting label="Usual times" hint="Filled in on every new booking.">
                <div className="grid gap-3 sm:grid-cols-2">
                  <TimeSelect id="s-in-time" icon={SignIn} label="Check-in time" value={settings.checkInTime} onChange={(v) => apply({ checkInTime: v })} />
                  <TimeSelect id="s-out-time" icon={SignOut} label="Check-out time" value={settings.checkOutTime} onChange={(v) => apply({ checkOutTime: v })} />
                </div>
              </Setting>
              <SwitchRow
                label="Check guests out automatically"
                hint="Stays become Checked out after the leaving time. Check-in is always by hand."
                checked={settings.autoCheckout !== false}
                onChange={(on) => apply({ autoCheckout: on }, on ? 'Automatic check-out is on' : 'Automatic check-out is off')}
              />
            </Group>

            )}

            {tab === 'rooms' && (
            <Group id="rooms" icon={Bed} title="Rooms" scope="Everyone" hint="Off hides a room from the calendar. Bookings are kept.">
              <div className="space-y-6">
                {(rooms.data ? floors : ['1', '2', '3']).map((f) => {
                  const list = roomList.filter((r) => floorOf(r) === f);
                  if (rooms.data && !list.length) return null;
                  return (
                    <section key={f} aria-labelledby={`rooms-floor-${f}`} className="space-y-3">
                      <h3 id={`rooms-floor-${f}`} className="t-headline">{floorLabel(f)}</h3>
                      <ul className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(7.5rem, 1fr))' }}>
                        {rooms.data ? list.map((r) => {
                          const tone = roomShade(r, settings);
                          const on = act[r.id] ?? r.active;
                          return (
                            <li key={r.id}>
                              <label className="btn w-full cursor-pointer justify-start gap-2 px-3 focus-within:outline-2 focus-within:outline-accent" style={{ borderColor: on ? tone.edge : undefined }}>
                                <Switch size="sm" icons={false} name={`room-${r.number}`} checked={on} onChange={(v) => setActive(r, v)} />
                                <span aria-hidden="true" className="size-3 shrink-0 rounded-sm border border-[rgb(var(--edge-rgb)/0.2)]" style={{ backgroundColor: tone.fill }} />
                                <span className={`font-mono ${on ? '' : 'text-muted line-through'}`}>{r.number}</span>
                                {!on && <span className="text-[0.9375rem] text-muted">off</span>}
                              </label>
                            </li>
                          );
                        }) : [0, 1, 2, 3, 4].map((i) => (
                          <li key={i}><div className="skeleton h-tap rounded-lg" aria-hidden="true" /></li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </Group>

            )}

            {tab === 'account' && <AccountPanel />}
          </div>
        </div>
      </div>
    </Layout>
  );
}

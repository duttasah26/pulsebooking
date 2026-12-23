import { createContext, useContext, useEffect, useState } from 'react';
import { Bed, CalendarBlank, Clock, Palette, SlidersHorizontal, TextAa, UserCircle, WarningCircle } from '@phosphor-icons/react';
import Layout from '../components/Layout';
import TimeSelect from '../components/TimeSelect';
import ColorPicker from '../components/booking/ColorPicker';
import { Segmented } from '../components/FilterParts';
import AccountPanel from '../components/settings/AccountPanel';
import { useSettings } from '../components/SettingsProvider';
import DrawCheck from '../components/DrawCheck';
import { CheckInIcon, CheckOutIcon } from '../components/StayIcons';
import { floorLabel, floorOf } from '../components/calendar/floors';
import Switch from '../components/Switch';
import { STATUS_SWATCHES, roomShade, statusColor, stayColor } from '../lib/colors';
import { api, useApi } from '../lib/useApi';
import { useQueryState } from '../lib/useQueryState';
import { tabKeys } from '../lib/tabKeys';
import { OVERVIEW_PARTS, useFirstView, useOverviewParts, useRowSize, useShowDone } from '../lib/devicePrefs';
import { THEMES, useTheme } from '../lib/theme';

/*
  Settings, in tabs. From tablet width the tabs are listed on the left; on a phone they are one row under the header.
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

// What the last change did, told beside the setting that changed: { at, state: 'saving' | 'saved' | 'failed', text, n }.
const NoteCtx = createContext(null);
// `only` shows just the failure or just the rest, where the two go in different places.
function Note({ at, only }) {
  const note = useContext(NoteCtx);
  if (note?.at !== at || (only && (only === 'failed') !== (note.state === 'failed'))) return null;
  if (note.state === 'failed') {
    return (
      <span role="alert" className="flex animate-fade items-start gap-2 text-[0.9375rem] font-medium leading-5 text-danger">
        <WarningCircle size={20} weight="fill" aria-hidden="true" className="shrink-0" /> {note.text}
      </span>
    );
  }
  // A save that takes long enough to notice (400ms) says it is on its way; a quick one goes straight to Saved.
  if (note.state === 'saving') return <span className="text-[0.9375rem] font-medium leading-5 text-muted [animation:fade-in_var(--dur-base)_var(--ease-out)_400ms_backwards]">Saving</span>;
  return (
    <span key={note.n} className="saved-note inline-flex items-center gap-1 text-[0.9375rem] font-semibold leading-5 text-accent-text">
      <DrawCheck size={16} /> Saved
    </span>
  );
}

// One group of settings: a clear heading, who it applies to, and the settings under it.
function Group({ id, icon: Icon, title, scope, hint, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="relative scroll-mt-32 space-y-6 rounded-lg border border-line bg-surface p-3 sm:p-6">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id={`${id}-title`} className="t-title font-semibold">{title}</h2>
          {scope && <span className="badge">{scope}</span>}
          <Note at={id} only="failed" />
        </div>
        {hint && <p className="t-footnote">{hint}</p>}
      </div>
      {children}
      {/* Saved sits on the card's top edge, so nothing under the thumb moves. */}
      <span className="absolute right-3 top-0 !mt-0 -translate-y-1/2 rounded-md bg-surface px-1 empty:hidden">
        <Note at={id} only="ok" />
      </span>
    </section>
  );
}

// One setting: its name and what it does, with the control below.
function Setting({ label, hint, at, children }) {
  return (
    <div className="space-y-3 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="t-headline">{label}</p>
          {at && <Note at={at} />}
        </div>
        {hint && <p className="t-footnote">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

// An on or off switch, large enough to hit with a thumb. On a phone the name and the switch share the first line and the hint runs
// the full width under them (the switch's own tick and cross say On or Off); from tablet width the switch stands beside both.
function SwitchRow({ label, hint, at, checked, onChange }) {
  return (
    <label className="grid min-h-bar cursor-pointer grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 border-t border-line pt-6 first:border-t-0 first:pt-0 md:gap-x-4">
      <span className="t-headline min-w-0">{label}</span>
      {/* Saved sits out of the flow (above the switch on a phone, under it on a wider screen), so the row keeps its height. */}
      <span className={`relative flex shrink-0 items-center gap-4 ${hint ? 'md:row-span-2' : ''}`}>
        <Switch icons checked={checked} onChange={onChange} />
        <span className="hidden w-8 shrink-0 text-base font-semibold md:block" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
        <span className="absolute bottom-full right-0 whitespace-nowrap md:bottom-auto md:top-full">
          <Note at={at} only="ok" />
        </span>
      </span>
      {hint && <span className="t-footnote col-span-2 md:col-span-1">{hint}</span>}
      <span className="col-span-2 empty:hidden md:col-span-1">
        <Note at={at} only="failed" />
      </span>
    </label>
  );
}

// The sample of a colour next to its picker.
function Row({ sample, at, children }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[7.5rem_1fr]">
      <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
        {sample}
        <Note at={at} />
      </div>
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
  const rooms = useApi('/api/rooms?all=1');
  const [note, setNote] = useState(null);
  const say = (at, state = 'saved', text = '') => setNote((old) => ({ at, state, text, n: (old?.n ?? 0) + 1 }));
  useEffect(() => {
    if (note?.state !== 'saved') return undefined;
    const t = setTimeout(() => setNote(null), 2000);
    return () => clearTimeout(t);
  }, [note]);
  // A failed change has already been undone on screen; say so and what to do about it.
  const failed = (at, err) => say(at, 'failed', err instanceof TypeError ? 'Not saved. Check the connection, then try again.' : `Not saved. ${err.message.replace(/\.?$/, '.')} Try again.`);
  const [tabParam, setTab] = useQueryState('tab', 'look');
  const tab = TABS.some((t) => t.id === tabParam) ? tabParam : 'look';
  // On a phone the tabs are one row (icon over a short word), sized so all five fit at 320 even with Extra large text.

  // Every change saves by itself and says so.
  // A choice that is already the saved one sends nothing and says nothing.
  const changes = (change) => Object.entries(change).some(([k, v]) => (v && typeof v === 'object'
    ? Object.entries(v).some(([key, val]) => (settings[k]?.[key] ?? null) !== val)
    : settings[k] !== v));
  const apply = async (at, change) => {
    if (!changes(change)) return;
    say(at, 'saving');
    try {
      await save(change);
      say(at);
    } catch (err) {
      failed(at, err);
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
    const at = `floor-rooms-${floorOf(room)}`;
    say(at, 'saving');
    try {
      await api(`/api/rooms/${room.id}`, { method: 'PATCH', body: { active } });
      rooms.reload();
      say(at);
    } catch (err) {
      setAct((a) => { const { [room.id]: _, ...rest } = a; return rest; });
      failed(at, err);
    }
  };
  const resetColours = () => apply('reset',
    { floorColors: Object.fromEntries(floors.map((f) => [f, null])), statusColors: { confirmed: null, on_hold: null }, stayColors: { checkIn: null, checkOut: null } },
  );

  return (
    <Layout title="Settings">
      <NoteCtx.Provider value={note}>
      <div className="mx-auto max-w-5xl">
        <h1 className="t-display">Settings</h1>
        <p role="status" aria-live="polite" className="sr-only">{note?.state === 'saved' ? 'Saved' : ''}</p>

        <div className="mt-2 grid grid-cols-[minmax(0,1fr)] items-start gap-2 md:grid-cols-[4.5rem_minmax(0,1fr)] md:gap-3 lg:mt-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
          <div
            role="tablist"
            aria-label="Settings"
            onKeyDown={tabKeys}
            className="sticky top-[calc(3.5rem+var(--app-top))] z-20 -mx-4 flex gap-1 bg-canvas px-4 py-1 md:top-[calc(4.5rem+var(--app-top))] md:mx-0 md:flex-col md:bg-transparent md:p-0 short:top-[calc(3.5rem+var(--app-top))] lg:top-16"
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
                  onClick={() => { setTab(id); setNote(null); }}
                  className={`btn min-w-0 flex-auto flex-col gap-1 px-0 py-2 text-[length:min(0.875rem,4.2vw)] leading-4 md:flex-none md:gap-0.5 md:px-1 md:text-sm lg:shrink-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0 lg:text-[0.9375rem] ${on ? 'btn-on' : 'btn-quiet'}`}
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
            <Group id="theme" icon={Palette} title="Theme" scope="This device only">
              <Segmented
                legend="Theme"
                legendHidden
                min="3.25rem"
                options={THEMES}
                value={theme}
                onChange={(v) => { if (v === theme) return; setTheme(v); say('theme'); }}
              />
            </Group>

            <Group id="looks" icon={TextAa} title="Text size" scope="This device only">
              <Segmented
                legend="Text size"
                legendHidden
                min="3.25rem"
                options={[['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']]}
                value={textSize}
                onChange={(v) => { if (v === textSize) return; setTextSize(v); say('looks'); }}
              />
              <p className="rounded-lg bg-surface-2 p-4 text-base leading-relaxed">
                Room 101 is free from Sat 10 Oct to Sun 11 Oct. Tap a day to see who is arriving and leaving.
              </p>
            </Group>

            <Group id="colours" icon={Palette} title="Colours" scope="Everyone">
              <Setting label="Floors">
                <div className="space-y-4">
                  {floors.map((f) => {
                    const tone = roomShade({ number: f }, settings);
                    return (
                      <Row
                        key={f}
                        at={`floor-${f}`}
                        sample={
                          <span className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border px-3 font-mono text-[0.9375rem] font-semibold" style={{ backgroundColor: tone.fill, borderColor: tone.edge }}>
                            {f}01
                          </span>
                        }
                      >
                        <ColorPicker id={`floor-${f}`} label={floorLabel(f)} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.floorColors[f] ?? null} onChange={(color) => apply(`floor-${f}`, { floorColors: { [f]: color } })} />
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
                        at={`status-${key}`}
                        sample={
                          <span className={`inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border px-3 text-[0.9375rem] font-medium ${key === 'on_hold' ? 'border-dashed' : ''}`} style={{ backgroundColor: tone.bg, borderColor: tone.border }}>
                            {key === 'on_hold' ? 'On hold' : 'Confirmed'}
                          </span>
                        }
                      >
                        <ColorPicker id={`status-${key}`} label={label} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.statusColors[key] ?? null} onChange={(color) => apply(`status-${key}`, { statusColors: { [key]: color } })} />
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
                        at={`stay-${key}`}
                        sample={
                          <span className="inline-flex min-h-8 min-w-24 items-center justify-center rounded-lg border-2 px-3 text-[0.9375rem] font-semibold" style={{ backgroundColor: tone.bg, borderColor: tone.border }}>
                            {sample}
                          </span>
                        }
                      >
                        <ColorPicker id={`stay-${key}`} label={label} autoLabel="Default" swatches={STATUS_SWATCHES} color={settings.stayColors?.[key] ?? null} onChange={(color) => apply(`stay-${key}`, { stayColors: { [key]: color } })} />
                      </Row>
                    );
                  })}
                </div>
              </Setting>

              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn" onClick={resetColours}>
                  Reset All Colours
                </button>
                <Note at="reset" />
              </div>
            </Group>

              </>
            )}

            {tab === 'calendar' && (
              <>
                <Group id="calendar" icon={CalendarBlank} title="Calendar" scope="This device only">
                  <Setting at="firstView" label="First view">
                    <Segmented
                      legend="First view"
                      legendHidden
                      min="3.25rem"
                      options={[['timeline', 'Timeline'], ['month', 'Month']]}
                      value={firstView}
                      onChange={(v) => { if (v === firstView) return; setFirstView(v); say('firstView'); }}
                    />
                  </Setting>
                  <Setting at="rowSize" label="Row size" hint="Roomy makes rows taller, so rooms may need scrolling.">
                    <Segmented
                      legend="Row size"
                      legendHidden
                      min="3.25rem"
                      options={[['standard', 'Standard'], ['roomy', 'Roomy']]}
                      value={rowSize}
                      onChange={(v) => { if (v === rowSize) return; setRowSize(v); say('rowSize'); }}
                    />
                  </Setting>
                  <SwitchRow
                    at="showDone"
                    label="Show checked-out stays"
                    checked={showDone}
                    onChange={(on) => { setShowDone(on); say('showDone'); }}
                  />
                </Group>

                <Group id="overview" icon={SlidersHorizontal} title="Overview" scope="This device only">
                  {OVERVIEW_PARTS.map(([key, label]) => (
                    <SwitchRow
                      key={key}
                      at={`part-${key}`}
                      label={label}
                      checked={overview[key] !== false}
                      onChange={(on) => { setOverview({ ...overview, [key]: on }); say(`part-${key}`); }}
                    />
                  ))}
                </Group>
              </>
            )}

            {tab === 'bookings' && (
            <Group id="bookings" icon={Clock} title="Bookings" scope="Everyone">
              <Setting at="times" label="Usual times" hint="Filled in on every new booking.">
                <div className="grid gap-3 sm:grid-cols-2">
                  <TimeSelect id="s-in-time" icon={CheckInIcon} label="Check-in time" value={settings.checkInTime} onChange={(v) => apply('times', { checkInTime: v })} />
                  <TimeSelect id="s-out-time" icon={CheckOutIcon} label="Check-out time" value={settings.checkOutTime} onChange={(v) => apply('times', { checkOutTime: v })} />
                </div>
              </Setting>
              <SwitchRow
                at="autoCheckout"
                label="Check guests out automatically"
                hint="Stays become Checked out after the leaving time. Check-in is always by hand."
                checked={settings.autoCheckout !== false}
                onChange={(on) => apply('autoCheckout', { autoCheckout: on })}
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
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 id={`rooms-floor-${f}`} className="t-headline">{floorLabel(f)}</h3>
                        <Note at={`floor-rooms-${f}`} />
                      </div>
                      <ul className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(7.5rem, 1fr))' }}>
                        {rooms.data ? list.map((r) => {
                          const tone = roomShade(r, settings);
                          const on = act[r.id] ?? r.active;
                          return (
                            <li key={r.id}>
                              <label className="btn w-full cursor-pointer justify-start gap-2 px-2 focus-within:outline-2 focus-within:outline-accent" style={{ borderColor: on ? tone.edge : undefined }}>
                                <Switch size="sm" icons={false} name={`room-${r.number}`} checked={on} onChange={(v) => setActive(r, v)} />
                                <span aria-hidden="true" className="size-3 shrink-0 rounded-sm border border-[rgb(var(--edge-rgb)/0.2)]" style={{ backgroundColor: tone.fill }} />
                                <span className={`font-mono ${on ? '' : 'text-muted line-through'}`}>{r.number}</span>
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
      </NoteCtx.Provider>
    </Layout>
  );
}

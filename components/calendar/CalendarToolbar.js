import { useRef, useState } from 'react';
import { ArrowCounterClockwise, ArrowUUpLeft, ArrowUUpRight, CalendarBlank, CaretLeft, CaretRight, CaretUpDown, CheckSquare, Clock, Cursor, Hand, Plus } from '@phosphor-icons/react';
import ToolButton from './ToolButton';
import ViewTabs from './ViewTabs';
import { useMotionBits } from '../../lib/useMotionBits';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { ZoomControl } from './ZoomBar';
import RangePopover from './RangePopover';
import ViewMenu from './ViewMenu';
import { SPANS } from './useCalendarParams';
import { daysInMonth, monthStart, today } from '../../lib/dates';

// A small group of tool buttons, set apart from the next group by space alone.
function Strip({ label, children }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 items-center gap-1">
      {children}
    </div>
  );
}

// Timeline length: 7, 14 or 30 days, or a custom range (which opens the same panel as Go to).
function RangeSelect({ span, monthAligned, onCustom, set, onResetView, className = '!w-auto shrink-0' }) {
  const preset = SPANS.includes(span);
  // Choosing a length starts from the default view for it: the days fill the screen again, from the first day.
  const choose = (value) => {
    if (value === 'custom') return onCustom();
    if (value === 'month') {
      const first = monthStart(today()); // this calendar month, 1st to last day
      set({ date: first, span: daysInMonth(first) });
      return onResetView();
    }
    set({ span: Number(value) });
    onResetView();
  };
  return (
    // A pop-up button: grey like View and zoom, showing the current choice.
    <select aria-label="Days shown" className={`btn pop-btn ${className}`} value={monthAligned ? 'month' : span} onChange={(e) => choose(e.target.value)}>
      {SPANS.map((n) => <option key={n} value={n}>{n} days</option>)}
      <option value="month">This month</option>
      {!preset && !monthAligned && <option value={span}>{span} days (custom)</option>}
      <option value="custom">Custom range…</option>
    </select>
  );
}

// Top row: step buttons, Today, Go to, and the heading in large type. Second row: the view tabs, floors and range. On
// narrow screens the New booking button, the tools (Open, Select, Hold) and undo / redo sit here too; on wide screens they
// live in the pane on the left. A phone held sideways has no height to spare, so both rows become one: the second row
// scrolls sideways beside the first.
export default function CalendarToolbar({
  view, date, span, title, onStep, set, floorKeys, shownFloors, onToggleFloor, showDone = true, onToggleDone,
  monthAligned, onHome, onResetView, wide, phone = false, summary = null, canTool, quickHold, drawing, touchSelect, hand, onToggleMouse, onToggleSelect, onToggleHold, onToggleHand, history, zoom, onZoom, onNew,
}) {
  const [rangeOpen, setRangeOpen] = useState(false);
  const sideways = useMediaQuery('(orientation: landscape) and (max-height: 500px)');
  const titleSwipe = useRef(null);
  const swipe = useRef(null);
  const bits = useMotionBits();
  const stepDir = useRef(1); // which way the date was last stepped, so the heading can slide the same way
  const step = (dir) => {
    stepDir.current = dir;
    onStep(dir);
  };
  const onTouchStart = (e) => {
    const t = e.touches[0];
    swipe.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    if (Math.abs(dx) > 70 && Math.abs(t.clientY - s.y) < 40) step(dx < 0 ? 1 : -1); // left: later days, right: earlier days
  };
  const show = ({ date: d, span: n }) => {
    setRangeOpen(false);
    onResetView();
    set(n === 1 ? { date: d } : { date: d, span: n, view: 'timeline' }); // one day just jumps; more opens the timeline for those days
  };
  // An upright phone gets one bar, like a native calendar app: the heading (tap it for the date panel; swipe it up for the next stretch of days,
  // down for the one before), Today, View, and Reset view. The view tabs sit under it. Swiping the bar sideways still steps the days.
  if (phone && !sideways) {
    const titleDown = (e) => {
      e.stopPropagation(); // the bar's sideways swipe must not also read this touch
      titleSwipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, moved: false };
    };
    const titleUp = (e) => {
      e.stopPropagation();
      const sw = titleSwipe.current;
      if (!sw) return;
      const dy = e.changedTouches[0].clientY - sw.y;
      const dx = e.changedTouches[0].clientX - sw.x;
      if (Math.abs(dy) > 32 && Math.abs(dx) < 40) {
        sw.moved = true;
        step(dy < 0 ? 1 : -1); // up: later, down: earlier, like turning a wheel
      }
    };
    return (
      <div className="space-y-3">
        <div
          className="flex items-center gap-2"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onTouchCancel={() => { swipe.current = null; }}
        >
          <div className="relative min-w-0 flex-1">
            <button
              type="button"
              className="flex min-h-11 w-full touch-none items-center gap-2 text-left"
              aria-expanded={rangeOpen}
              aria-label={`${title}. Open the date panel. Swipe up or down for later or earlier days`}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={titleDown}
              onTouchEnd={titleUp}
              onClick={() => {
                if (titleSwipe.current?.moved) { titleSwipe.current = null; return; } // a swipe, not a tap
                setRangeOpen((o) => !o);
              }}
            >
              <h1 className="min-w-0 truncate text-[1.375rem] font-bold leading-tight tracking-[-0.015em]">{bits ? <bits.TitleSwap text={title} dir={stepDir.current} /> : title}</h1>
              <CaretUpDown size={18} weight="bold" aria-hidden="true" className="shrink-0 text-muted" />
            </button>
            {rangeOpen && <RangePopover date={date} span={span} onShow={show} onClose={() => setRangeOpen(false)} onToday={() => { setRangeOpen(false); onResetView(); set({ date: today() }); onHome(); }} />}
          </div>
          <button
            type="button"
            className={`btn btn-icon shrink-0 ${rangeOpen ? 'btn-on' : 'btn-quiet'}`}
            aria-expanded={rangeOpen}
            onPointerDown={(e) => e.stopPropagation()} // so the panel's click-outside close does not fight this button
            onClick={() => setRangeOpen((o) => !o)}
            aria-label="Go to a date"
            title="Go to a date, or choose a range of days"
          >
            <CalendarBlank size={22} aria-hidden="true" />
          </button>
          <ViewMenu
            compact
            floorKeys={floorKeys}
            shownFloors={shownFloors}
            onToggleFloor={onToggleFloor}
            showDone={showDone}
            onToggleDone={onToggleDone && (view === 'timeline' || view === 'month') ? onToggleDone : undefined}
            days={view === 'timeline' ? <RangeSelect span={span} monthAligned={monthAligned} set={set} onCustom={() => setRangeOpen(true)} onResetView={onResetView} className="w-full" /> : null}
          />
          {canTool && (
            <button type="button" className="btn btn-quiet btn-icon shrink-0" onClick={onResetView} aria-label="Reset view" title="Reset view: zoom and days back to normal">
              <ArrowCounterClockwise size={22} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="no-scrollbar min-w-0 overflow-x-auto">
            <ViewTabs view={view} onChange={(v) => set({ view: v })} />
          </div>
          <div role="group" aria-label="Move through the days" className="ml-auto flex shrink-0 items-center gap-1">
            <button type="button" className="btn btn-icon" onClick={() => step(-1)} aria-label="Previous">
              <CaretLeft size={20} weight="bold" aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-icon" onClick={() => step(1)} aria-label="Next">
              <CaretRight size={20} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    // On desktop the toolbar is a grid: the two rows on the left, and the Today tile on the right as tall as both of them together, so its top
    // lines up with the title row's and its bottom with the controls row's.
    <div className="space-y-3 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4 md:gap-y-4 md:space-y-0 short:flex short:items-center short:gap-1 short:space-y-0">
      {/* On a phone the top row is also a gesture: swipe it sideways to step to the next or earlier days. */}
      <div
        className="flex flex-wrap items-center gap-2 md:col-start-1 md:row-start-1 short:shrink-0 short:flex-nowrap short:gap-1"
        onTouchStart={phone ? onTouchStart : undefined}
        onTouchEnd={phone ? onTouchEnd : undefined}
        onTouchCancel={phone ? () => { swipe.current = null; } : undefined}
      >
        {/* A small phone held sideways, or one under 360px wide, has no width for the arrows beside the New Booking button:
            swiping this row steps the days instead. */}
        <div role="group" aria-label="Move through the days" className={`flex shrink-0 items-center gap-1 ${phone ? 'short:max-[699px]:[&>button:not(:nth-child(2))]:hidden max-[359px]:[&>button:not(:nth-child(2))]:hidden' : ''}`}>
          <button type="button" className="btn btn-icon shrink-0" onClick={() => step(-1)} aria-label="Previous">
            <CaretLeft className="ico-left" size={18} />
          </button>
          <button type="button" className="btn shrink-0 px-4 font-semibold short:px-2" onClick={() => { set({ date: today() }); onHome(); }}>Today</button>
          <button type="button" className="btn btn-icon shrink-0" onClick={() => step(1)} aria-label="Next">
            <CaretRight className="ico-right" size={18} />
          </button>
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            className={`btn min-w-11 gap-2 px-3 short:px-2 ${rangeOpen ? 'btn-on' : ''}`}
            title="Go to a date, or choose a range of days"
            aria-expanded={rangeOpen}
            onPointerDown={(e) => e.stopPropagation()} // so the panel's click-outside close does not fight this button
            onClick={() => setRangeOpen((o) => !o)}
          >
            <CalendarBlank size={18} aria-hidden="true" />
            <span className={phone ? 'sr-only' : 'sr-only @[44rem]:not-sr-only'}>Go to…</span>
            {/* A phone held sideways shows the heading on this button, so the row has one button fewer. */}
            {phone && <span aria-hidden="true" className="hidden max-w-36 truncate font-semibold short:inline">{title}</span>}
          </button>
          {rangeOpen && <RangePopover date={date} span={span} onShow={show} onClose={() => setRangeOpen(false)} />}
        </div>
        <div className={`flex min-w-0 flex-1 basis-48 items-center gap-2 max-md:basis-full md:mx-2 short:flex-none short:basis-auto ${phone ? 'short:sr-only' : ''}`}>
          <div className="min-w-0 flex-1">
            <h1 className="min-w-0 text-[1.375rem] font-bold leading-tight tracking-[-0.015em] @[44rem]:text-[1.75rem] short:max-w-36 short:truncate short:text-base">{bits ? <bits.TitleSwap text={title} dir={stepDir.current} /> : title}</h1>
            {summary && <div className="mt-0.5 md:hidden">{summary}</div>}
          </div>
        </div>
      </div>
      {summary && <div className="hidden md:col-start-2 md:row-span-2 md:row-start-1 md:flex md:items-stretch short:hidden">{summary}</div>}

      {/* Row 2: what to look at. On a phone it is one line that scrolls sideways, so it never wraps into three. */}
      <div className="no-scrollbar flex flex-wrap items-center gap-2 md:gap-3 max-md:flex-nowrap max-md:overflow-x-auto md:col-start-1 md:row-start-2 short:min-w-0 short:flex-1 short:flex-nowrap short:gap-1 short:overflow-x-auto">
        <ViewTabs view={view} onChange={(v) => set({ view: v })} />
        {/* On a phone the days shown live in the View menu and zoom is a pinch, so this row fits the screen without scrolling. */}
        <ViewMenu
          compact={phone}
          floorKeys={floorKeys}
          shownFloors={shownFloors}
          onToggleFloor={onToggleFloor}
          showDone={showDone}
          onToggleDone={onToggleDone && (view === 'timeline' || view === 'month') ? onToggleDone : undefined}
          days={phone && view === 'timeline' ? <RangeSelect span={span} monthAligned={monthAligned} set={set} onCustom={() => setRangeOpen(true)} onResetView={onResetView} className="w-full" /> : null}
        />
        {phone && canTool && (
          <button type="button" className="btn btn-icon shrink-0" onClick={onResetView} aria-label="Reset view" title="Reset view: zoom and days back to normal">
            <ArrowCounterClockwise size={20} aria-hidden="true" />
          </button>
        )}
        {/* Range and zoom are one group: how much of the calendar you see. */}
        {!phone && (
          <div className="flex items-center gap-2">
            {view === 'timeline' && <RangeSelect span={span} monthAligned={monthAligned} set={set} onCustom={() => setRangeOpen(true)} onResetView={onResetView} />}
            {canTool && onZoom && <ZoomControl zoom={zoom} onChange={onZoom} />}
          </div>
        )}
        {phone && onNew && (
          <button type="button" className="btn btn-primary btn-icon ml-auto hidden shrink-0 short:inline-flex" onClick={onNew} aria-label="New booking" title="New booking">
            <Plus className="ico-turn" size={20} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Row 3 (phones and tablets; the desktop has the tool column): New Booking, the tools and Undo / Redo, in one line that
          scrolls sideways when it is wider than the screen. */}
      {!wide && !phone && (
        <div className="no-scrollbar flex items-center gap-4 overflow-x-auto">
          {onNew && (
            <Strip label="New">
              <ToolButton icon={Plus} tone="green" label="New Booking" title="New Booking: draw the stay on the calendar, or type the dates" on={drawing} onClick={onNew} />
            </Strip>
          )}
          {canTool && (
            <Strip label="Tools">
              <ToolButton icon={Cursor} tone="ink" label="Open" title="Open: tap a booking to see it" on={!quickHold && !touchSelect && !hand && !drawing} onClick={onToggleMouse} />
              <ToolButton icon={CheckSquare} label="Select" title="Select: tap bookings to pick several, then delete them together" on={touchSelect} onClick={onToggleSelect} />
              <ToolButton icon={Clock} tone="amber" label="On Hold" title="On Hold: tap the first and last free night to put a room on hold, or drag a booking to move it" on={quickHold} onClick={onToggleHold} />
              <ToolButton icon={Hand} label="Hand" title="Hand: drag the calendar to move around it" on={hand} onClick={onToggleHand} />
            </Strip>
          )}
          <Strip label="History">
            <ToolButton iconOnly icon={ArrowUUpLeft} label="Undo" title={history.canUndo ? `Undo: ${history.undoLabel} (Ctrl+Z)` : 'Nothing to undo'} disabled={!history.canUndo} onClick={history.undo} />
            <ToolButton iconOnly icon={ArrowUUpRight} label="Redo" title={history.canRedo ? `Redo: ${history.redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo'} disabled={!history.canRedo} onClick={history.redo} />
          </Strip>
        </div>
      )}
    </div>
  );
}

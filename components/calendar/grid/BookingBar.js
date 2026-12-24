import { PushPin } from '@phosphor-icons/react';
import { useIsPinned } from '../../../lib/pinned';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, X } from '@phosphor-icons/react';
import { CheckInIcon } from '../../StayIcons';
import { useSettings } from '../../SettingsProvider';
import { colorFor, roomShade, statusColor } from '../../../lib/colors';
import { fmtShort } from '../../../lib/dates';
import { packInfo } from './barInfo';
import { LABEL, MONTH_HEAD } from './gridLayout';

// One size observer for every bar on the calendar (a busy month has hundreds), not one each.
const sizeWatchers = new WeakMap();
let sharedObserver = null;
function watchSize(el, onSize) {
  sharedObserver ??= new ResizeObserver((entries) => entries.forEach((e) => sizeWatchers.get(e.target)?.(e.contentRect)));
  sizeWatchers.set(el, onSize);
  sharedObserver.observe(el);
  return () => {
    sharedObserver.unobserve(el);
    sizeWatchers.delete(el);
  };
}

// One booking drawn over the grid. Colour: the booking's own, else its guest's, else its status (on hold yellow,
// confirmed green). A hold is hatched with a dashed border and carries its own remove button, so it is a group of two
// buttons (the second, an X, cancels it); any other booking is a single button. In select mode every bar is one button that ticks it for bulk delete.
// The timeline bar says more the room it really has (measured, see barInfo.js): dates, status, nights, room and times are
// packed into lines like words, and whatever does not fit is left out rather than cut in half.
// Bars adapt to the width they get (container queries): icons appear from 70px. In the month sheet a narrow bar sets
// the name level at its top and lets it wrap word by word down its height; text is never turned on its side.
export default function BookingBar({ b, g, rows, style: placement, active, selectMode, picked, onOpen, onPick, onView, onOpenGroup, onDelete, resizing, movable, onMoveStart, faded = false, large = false, phone = false }) {
  const { settings } = useSettings();
  const c = colorFor(b, settings);
  const hold = b.status === 'on_hold';
  const finished = b.status === 'checked_out';
  const pinned = useIsPinned(b.id);
  // A finger has no Ctrl key: on phones the Select tool makes a tap pick a booking; pressing and holding one for half a
  // second also picks it (then taps pick or unpick). With the Hold tool a finger drags the bar (touch-none stops the page scrolling instead).
  const press = useRef({ timer: null, fired: false });
  const pressStart = (e) => {
    if (e.pointerType !== 'touch') return;
    press.current.fired = false;
    clearTimeout(press.current.timer);
    press.current.timer = setTimeout(() => {
      press.current.fired = true;
      onPick(b);
    }, 500);
  };
  const pressEnd = () => clearTimeout(press.current.timer);
  // A click makes the bar squash and spring back (the class is taken off and put on again so every click plays it). Not from the
  // keyboard (detail 0). What marks a chosen bar is a data attribute, so choosing it never rewrites the classes and cuts the spring off.
  const boing = (el, e) => {
    if (!el || !e.detail) return;
    el.classList.remove('animate-boing');
    void el.offsetWidth;
    el.classList.add('animate-boing');
  };
  const pressProps = {
    onPointerDown: (e) => (movable ? onMoveStart(e, b, 'move') : pressStart(e)),
    onPointerUp: pressEnd,
    onPointerLeave: pressEnd,
    onPointerCancel: pressEnd,
    onClickCapture: (e) => {
      if (press.current.fired) {
        e.stopPropagation(); // the click that ends a long press must not also open the booking
        e.preventDefault();
        press.current.fired = false;
      }
    },
    onContextMenu: (e) => e.preventDefault(),
    // A mouse or finger never leaves focus on a bar, so no focus ring appears, not even when a panel closes. The keyboard still does.
    onMouseDown: (e) => {
      e.preventDefault();
      document.activeElement?.blur?.();
    },
  };
  // The bar's real size, so the details can be fitted to it.
  const rootRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!rows || !el) return undefined;
    return watchSize(el, ({ width, height }) => {
      setSize((prev) => (Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1 ? prev : { w: width, h: height }));
    });
  }, [rows, hold, selectMode]); // the bar is a different element as a hold, and in select mode
  const roomTone = roomShade({ number: b.room_number }, settings);
  const times = [b.check_in_time && `in ${b.check_in_time}`, b.check_out_time && `out ${b.check_out_time}`].filter(Boolean).join(', ');
  const label = `${b.name}, Room ${b.room_number}, ${fmtShort(b.check_in)} to ${fmtShort(b.check_out)}${times ? `, ${times}` : ''}`;

  // Open or picked: the bar takes its colour's chosen look (lib/colors): a bright fill with dark words. Everything on it takes the same words; no outline, no ring, no change of size, no hatching.
  const chosen = active || picked;
  const shape = `data-[chosen]:[&_*]:!text-inherit data-[chosen]:[&_[data-chip]]:!bg-transparent data-[chosen]:[&_[data-chip]]:!bg-none data-[chosen]:[&_[data-chip]]:!shadow-none data-[chosen]:[&_button]:!bg-transparent ${faded ? 'opacity-40 ' : ''}[&[data-cut]_svg]:hidden [&[data-cut]_[data-room-chip]]:hidden [&[data-tight]_[data-remove]]:hidden [&[data-cut]_[data-remove]_svg]:block animate-bar-in @container relative z-[1] flex min-w-0 ${rows ? 'items-center' : 'items-start py-1'} gap-1 overflow-clip rounded-lg border text-left ${g.tight ? `!py-0 text-xs [&_svg]:!size-3 ${phone ? 'font-semibold' : ''}` : size.h === 0 || size.h >= 26 ? (large ? 'text-base' : phone ? (rows ? 'text-sm font-semibold' : 'text-[13px] leading-4 font-semibold') : 'text-sm') : size.h >= 14 ? 'text-[13px] leading-[1.25]' : 'text-[11px] leading-none'} font-medium ${finished && !chosen ? 'text-ink/75 saturate-[0.6]' : 'text-ink'} ${
    hold ? 'border-dashed' : ''
  } ${
    g.cutStart ? (rows ? 'rounded-l-none border-l-0' : 'rounded-t-none border-t-0') : ''
  } ${g.cutEnd ? (rows ? 'rounded-r-none border-r-0' : 'rounded-b-none border-b-0') : ''}`;

  const style = {
    ...placement,
    ...g.margin,
    contain: 'size layout', // its size comes from its nights, so moving the name inside it never lays the whole grid out again
    ...(g.tight ? { lineHeight: `${g.inner}px` } : {}), // the line is exactly as tall as the bar's inside, so g, y and p stay whole
    // A finished stay is clearly faded: its colour washed toward the page, less saturated, its text at 75% (still above 5:1).
    backgroundColor: finished ? `color-mix(in srgb, ${c.bg} 35%, var(--surface))` : c.bg,
    borderColor: finished ? `color-mix(in srgb, ${c.border} 40%, var(--surface))` : c.border,
    boxShadow: '0 0 0 1.5px var(--surface)',
    ...(resizing ? { outline: '3px solid var(--accent)', outlineOffset: '1px' } : {}),
    // A finished stay is also struck through: thin light diagonal lines across it.
    ...(finished ? { backgroundImage: 'repeating-linear-gradient(45deg, transparent 0 6px, rgb(var(--ink-rgb) / 0.16) 6px 7px)' } : {}),
    ...(hold ? { backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 5px, rgb(var(--hatch-rgb) / var(--hatch-a)) 5px 7px)' } : {}),
    ...(chosen ? { ...(finished ? statusColor(b.status, settings) : c).chosen, backgroundImage: 'none' } : {}),
  };

  // Room for text beside the bar's own padding, icons, room chip and (on a hold) the remove button.
  const beside = (b.status === 'checked_in' ? 20 : hold ? 18 : 0) + (hold && !phone && size.w >= 96 ? 40 : 0) + (hold && !phone ? 28 : 0);
  const lines = useMemo(
    () => (rows ? packInfo(b, roomTone, hold, size.w - 4 - beside, size.h, true) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, b, roomTone.fill, roomTone.edge, hold, size.w, size.h, beside],
  );

  // The name stays in view: when a long booking runs past the edge of the screen (a stay from late October into November), its
  // name slides along the bar to the edge of the visible part, beside the room labels (timeline) or under the room names (month).
  // The grid moves the name itself (RoomGrid, fitNames): a sticky name as wide as its bar cannot slide.

  // Only on a bar big enough for the detail lines (zoomed in): a compact bar is just the name.
  const tick = b.status === 'confirmed' && <Check size={14} weight="bold" aria-label="Confirmed" className="ml-1 inline-block shrink-0 align-[-2px] text-ok-text" />;
  const content = (
    <>
      {pinned && <PushPin size={11} weight="fill" aria-label="Pinned" className="pointer-events-none absolute right-1 top-1 hidden text-ink/60 @min-[56px]:block" />}
      {b.status === 'checked_in' && <CheckInIcon size={16} className="hidden shrink-0 @min-[70px]:block" />}
      {hold && <Clock size={14} className="hidden shrink-0 @min-[70px]:block" />}
      {hold && !phone && (
        <span
          data-chip
          data-room-chip
          className="hidden shrink-0 rounded px-1 font-mono text-sm font-semibold leading-5 @min-[96px]:inline-block"
          style={{ backgroundColor: roomTone.fill, boxShadow: `inset 0 0 0 1px ${roomTone.edge}` }}
        >
          {b.room_number}
        </span>
      )}
      {lines.length === 0 ? (
        <span data-name className={`${rows ? 'truncate' : 'line-clamp-6 min-w-0 whitespace-normal leading-tight hyphens-auto [overflow-wrap:anywhere]'}`}>
          {b.name}
        </span>
      ) : (
        <span data-name className="flex min-w-0 flex-col justify-center gap-px leading-4">
          <span className="flex min-w-0 items-center"><span className="truncate font-semibold">{b.name}</span>{tick}</span>
          {lines.map((line) => (
            <span key={line.nodes[0].key} className="flex min-w-0 items-center gap-1 overflow-hidden font-normal">
              {line.nodes.map((n) => <span key={n.key} className="flex shrink-0 items-center gap-1">{n.node}</span>)}
            </span>
          ))}
        </span>
      )}
    </>
  );

  if (!hold || selectMode || phone) {
    return (
      <button
        type="button"
        data-bid={b.id}
        data-chosen={chosen || undefined}
        data-movable={movable ? '' : undefined}
        onClick={(e) => { boing(e.currentTarget, e); return selectMode || e.ctrlKey || e.shiftKey || e.metaKey ? onPick(b) : onOpen(b); }}
        onDoubleClick={() => onOpenGroup?.(b)}
        aria-pressed={selectMode ? Boolean(picked) : undefined}
        title={label}
        aria-label={`${label}, ${b.status.replace('_', ' ')}`}
        {...pressProps}
        ref={rootRef}
        className={`${shape} ${phone && !rows ? '!px-1' : '@min-[70px]:px-2'} px-1 transition-[filter,background-color,color] duration-150 ease-out active:duration-0 active:brightness-[0.92] hover:brightness-[0.97] ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
        style={style}
      >
        {content}
        </button>
    );
  }

  return (
    <div ref={rootRef} role="group" data-bid={b.id} data-chosen={chosen || undefined} data-movable={movable ? '' : undefined} aria-label={`${label}, on hold`} className={`${shape} transition-[filter,background-color,color] duration-150 ease-out has-[:active]:duration-0 has-[:active]:brightness-[0.92] pl-1 pr-0.5 @min-[70px]:pl-2`} style={style}>
      <button
        type="button"
        onClick={(e) => { boing(rootRef.current, e); return e.ctrlKey || e.shiftKey || e.metaKey ? onPick(b) : onOpen(b); }}
        onDoubleClick={() => onOpenGroup?.(b)}
        {...pressProps}
        title={label}
        className={`flex min-w-0 flex-1 ${rows ? 'items-center' : 'items-start'} gap-1 self-stretch text-left ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
      >
        {content}
      </button>
      <button
        type="button"
        data-remove
        aria-label={`Cancel hold, ${label}`}
        title="Cancel this hold (Undo brings it back)"
        onClick={() => onDelete?.(b)}
        className="relative grid size-5 shrink-0 place-items-center rounded-lg before:absolute before:-inset-x-2 before:-inset-y-1 before:content-[''] hover:bg-surface/70 @min-[70px]:size-6 [@media(pointer:coarse)]:before:-inset-x-3"
      >
        <X size={14} weight="bold" />
      </button>
    </div>
  );
}

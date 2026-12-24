import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CaretDown, CaretUpDown, Check } from '@phosphor-icons/react';

/*
  Pick one from a list: the app's own drop-down, used everywhere in place of the system's <select>.
    options: [[value, label, group?]]    group: a small heading drawn wherever it changes (a list longer than about seven has them)
    onChange(value)    look: 'field' in a form, 'tool' for a toolbar's grey button    before: an icon inside the field's start
  The list opens under its button, or above it when there is more room there, in the browser's top layer, so a sheet or a scrolling
  panel never cuts it. The keyboard's focus stays on the button: arrows, Home, End and typing the first letters move, Enter or Space
  picks, Escape and Tab close.
*/
export default function Select({ id, name, value, onChange, options, look = 'field', before = null, className = '', 'aria-label': label }) {
  const own = useId();
  const listId = `${own}-list`;
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const box = useRef(null);
  const button = useRef(null);
  const list = useRef(null);
  const typed = useRef({ text: '', when: 0 });
  const chosen = options.findIndex(([v]) => String(v) === String(value));
  const reveal = (i, block = 'nearest') => {
    const row = list.current?.querySelector(`[data-at="${i}"]`);
    if (!row) return;
    const l = list.current;
    const head = options.some((o) => o[2]) ? 36 : 0; // keep the heading above a row in sight
    const top = row.offsetTop;
    if (block === 'center') l.scrollTop = top - (l.clientHeight - row.offsetHeight) / 2;
    else if (top - head < l.scrollTop) l.scrollTop = top - head - 4;
    else if (top + row.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = top + row.offsetHeight - l.clientHeight + 4;
  };

  const show = () => { setAt(Math.max(0, chosen)); setOpen(true); };
  const move = (i) => { setAt(i); reveal(i); };
  const pick = (i) => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
    if (options[i] && i !== chosen) onChange(options[i][0]);
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    const el = list.current;
    const place = () => {
      const b = button.current.getBoundingClientRect();
      const screen = { w: document.documentElement.clientWidth, h: window.innerHeight };
      const below = screen.h - b.bottom - 12;
      const above = b.top - 12;
      el.style.minWidth = `${Math.min(b.width, screen.w - 16)}px`;
      el.style.maxHeight = 'none';
      const want = Math.min(360, el.scrollHeight + 2);
      const up = below < want && above > below;
      el.style.maxHeight = `${Math.max(96, Math.min(360, up ? above : below))}px`;
      el.style.left = `${Math.max(8, Math.min(b.left, screen.w - el.offsetWidth - 8))}px`;
      el.style.top = up ? 'auto' : `${b.bottom + 4}px`;
      el.style.bottom = up ? `${screen.h - b.top + 4}px` : 'auto';
      el.style.transformOrigin = up ? 'bottom left' : 'top left';
    };
    el.showPopover?.();
    place();
    reveal(Math.max(0, chosen), 'center');
    const again = (e) => {
      if (e.type === 'scroll' && el.contains(e.target)) return;
      const kept = el.scrollTop;
      place();
      el.scrollTop = kept;
    };
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    // The sheet or the calendar under the list must not move along with it.
    const own = (e) => e.stopPropagation();
    const kinds = ['touchstart', 'touchmove', 'touchend', 'wheel'];
    kinds.forEach((k) => el.addEventListener(k, own, { passive: true }));
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('scroll', again, true);
    window.addEventListener('resize', again);
    return () => {
      kinds.forEach((k) => el.removeEventListener(k, own));
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('scroll', again, true);
      window.removeEventListener('resize', again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // The choices changed while the list was open: never point past the end.
  useEffect(() => { if (at >= options.length) setAt(options.length - 1); }, [at, options.length]);

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const last = options.length - 1;
    const letter = e.key.length === 1 && e.key !== ' ';
    if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      return show();
    }
    if (e.key === 'Tab') return setOpen(false);
    e.stopPropagation(); // Escape closes the list, not the sheet around it; letters are not page shortcuts
    e.preventDefault();
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'Enter' || (e.key === ' ' && Date.now() - typed.current.when > 700)) pick(at);
    else if (e.key === 'ArrowDown') move(Math.min(last, at + 1));
    else if (e.key === 'ArrowUp') move(Math.max(0, at - 1));
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(last);
    else if (letter || e.key === ' ') {
      const now = Date.now();
      typed.current = { text: (now - typed.current.when > 700 ? '' : typed.current.text) + e.key.toLowerCase(), when: now };
      const hit = options.findIndex(([, l]) => String(l).toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) move(hit);
    }
  };

  const Caret = look === 'tool' ? CaretUpDown : CaretDown;
  return (
    <div ref={box} className={`relative ${look === 'tool' ? 'shrink-0' : 'min-w-0'}`}>
      {before}
      <button
        ref={button}
        id={id}
        name={name}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && at >= 0 ? `${own}-${at}` : undefined}
        aria-label={label}
        className={`${look === 'tool' ? 'btn justify-between' : 'field flex! items-center justify-between text-left'} gap-2 ${open ? 'is-open' : ''} ${className}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className="min-w-0 truncate">{options[chosen]?.[1] ?? '\u00a0'}</span>
        <Caret className="ico-still shrink-0" size={16} weight="bold" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={list}
          popover="manual"
          id={listId}
          role="listbox"
          aria-label={label}
          aria-labelledby={label ? undefined : id}
          className="select-list popover-in fixed inset-auto z-[80] m-0 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface p-1 text-base text-ink shadow-lg"
          onMouseDown={(e) => e.preventDefault()} // the button keeps the focus
        >
          {options.map(([v, text, group], i) => (
            <div key={String(v)} role="presentation">
              {group && group !== options[i - 1]?.[2] && <p aria-hidden="true" className="t-group px-3 pb-1 pt-3">{group}</p>}
              <div
                id={`${own}-${i}`}
                data-at={i}
                role="option"
                aria-selected={i === chosen}
                onPointerMove={(e) => e.pointerType === 'mouse' && at !== i && setAt(i)}
                onClick={() => pick(i)}
                className={`flex min-h-tap cursor-pointer select-none items-center justify-between gap-4 whitespace-nowrap rounded-md px-3 tabular-nums active:bg-tint lg:min-h-10 ${i === chosen ? 'bg-accent-soft font-semibold' : i === at ? 'bg-surface-2' : ''}`}
              >
                <span className="min-w-0 truncate">{text}</span>
                <Check size={18} weight="bold" aria-hidden="true" className={`shrink-0 text-accent-text ${i === chosen ? '' : 'invisible'}`} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

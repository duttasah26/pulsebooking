import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Minus, Plus } from '@phosphor-icons/react';
import RollNumber from '../RollNumber';
import DateField from '../DateField';
import TimeSelect from '../TimeSelect';

// The look shared by the new-booking form, the edit form and the booking details: plain sentence-case titles in dark ink,
// one card per group of related fields (never a box around every field), and big controls that are easy to read and hit.
// Card titles and the check-in / check-out ends carry a small icon, so the stacked cards of a form can be told apart at a glance.
// Field labels and buttons stay words alone.
// A phone, upright or held sideways: the same test as the sheet's (components/Sheet.js). Forms drawn only in the browser.
const PHONE = '(max-width: 767px), (orientation: landscape) and (max-height: 500px)';
export function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE).matches);
  useEffect(() => {
    const q = window.matchMedia(PHONE);
    const see = () => setPhone(q.matches);
    q.addEventListener('change', see);
    return () => q.removeEventListener('change', see);
  }, []);
  return phone;
}

export const TITLE = 'flex items-center gap-2 text-[1.0625rem] font-semibold leading-6 text-ink';

// A group of related fields under one title, as a card.
export function Card({ icon: Icon, title, children }) {
  return (
    <section className="card space-y-4">
      <h3 className={TITLE}>
        {Icon && <Icon size={20} aria-hidden="true" className="shrink-0 text-muted" />}
        {title}
      </h3>
      {children}
    </section>
  );
}

// One end of the stay (check-in or check-out): the title, the date (optional) and the time, as in the details.
export function Moment({ icon: Icon, tone, label, id, date, onDate, min, time, onTime }) {
  return (
    <div className="space-y-2 bg-surface p-4">
      <label htmlFor={`${id}-${date === undefined ? 'time' : 'date'}`} className={TITLE}>
        {Icon && <Icon size={20} aria-hidden="true" className={`shrink-0 ${tone ?? 'text-muted'}`} />}
        {label}
      </label>
      {date !== undefined && (
        <DateField id={`${id}-date`} name={`${id}-date`} className="font-semibold" value={date} min={min} onChange={(v) => v && onDate(v)} />
      )}
      <TimeSelect id={`${id}-time`} name={`${id}-time`} label="Time" value={time} onChange={onTime} hideLabel />
    </div>
  );
}

// Two Moments side by side in one bordered block.
export function MomentPair({ children }) {
  return <div className="grid grid-cols-2 gap-px bg-line">{children}</div>;
}

// A number with big minus and plus buttons (adults, children): no typing needed. The number rolls when it changes; minus at the
// lowest value nudges the number and holds.
export function Stepper({ label, value, onChange, min = 0 }) {
  const n = Number(value) || 0;
  const figure = useRef(null);
  const less = () => {
    if (n > min) return onChange(n - 1);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      figure.current.animate([{ translate: '0' }, { translate: '-4px' }, { translate: '0' }], { duration: 200, easing: 'ease-out' });
    }
    return undefined;
  };
  return (
    <div className="space-y-2">
      <p className={TITLE}>{label}</p>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={`btn btn-lg btn-icon ${n <= min ? 'opacity-45' : ''}`} onClick={less} aria-disabled={n <= min || undefined} aria-label={`One fewer ${label.toLowerCase()}`}>
          <Minus className="ico-still" size={20} aria-hidden="true" />
        </button>
        <output ref={figure} className="min-w-8 text-center text-[1.75rem] font-semibold" aria-label={`${n} ${label.toLowerCase()}`}><RollNumber value={n} /></output>
        <button type="button" className="btn btn-lg btn-icon" onClick={() => onChange(n + 1)} aria-label={`One more ${label.toLowerCase()}`}>
          <Plus className="ico-still" size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// The dark ring round the chosen one of a set of colours or statuses: it glides from the old choice to the new. Put `box` on the
// container (position relative), data-picked on the chosen button, and render <GlideRing ring={ring} /> inside the container.
export function useGlide() {
  const box = useRef(null);
  const ring = useRef(null);
  const last = useRef(null);
  useLayoutEffect(() => {
    const r = ring.current;
    const el = box.current?.querySelector('[data-picked]');
    if (!r) return;
    if (!el || !el.offsetWidth) {
      r.style.opacity = '0';
      last.current = null;
      return;
    }
    const to = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    Object.assign(r.style, { opacity: '1', width: `${to.w}px`, height: `${to.h}px`, translate: `${to.x}px ${to.y}px` });
    const from = last.current;
    last.current = to;
    if (!from || (from.x === to.x && from.y === to.y) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    r.animate([{ translate: `${from.x}px ${from.y}px`, scale: `${from.w / to.w} ${from.h / to.h}` }, { translate: `${to.x}px ${to.y}px`, scale: '1 1' }], { duration: 200, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' });
  });
  return [box, ring];
}
export function GlideRing({ ring }) {
  return <span ref={ring} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 origin-top-left rounded-lg opacity-0 ring-2 ring-ink ring-offset-2 ring-offset-surface" />;
}

// A few words to pick one from (booked via, rate plan): every choice is visible at once, so nothing hides in a dropdown.
// The chosen one is filled ink, like any selected button (.chip-on). options: [value, label] pairs.
export function Choice({ label, options, value, onChange, id }) {
  return (
    <fieldset>
      <legend id={id} className="label">{label}</legend>
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
        {options.map(([v, text]) => {
          const on = value === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(v)}
              className={`btn whitespace-normal px-4 py-2 text-left ${on ? 'chip-on' : ''}`}
            >
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

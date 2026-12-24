import { useEffect, useRef, useState } from 'react';
import { CaretDown, Check } from '@phosphor-icons/react';
import { useKeepInView } from '../../lib/useKeepInView';

// On a phone the page title is the list switch: the words of the list showing with a caret, opening a short menu.
//   options: [{ key, label, Icon? }]   value: the key showing   onChange(key)   name: read by screen readers before the label
//   splitAt: a line is drawn before this option, so a long menu reads as two groups
export default function TitleSwitch({ options, value, onChange, name, splitAt }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const panel = useRef(null);
  useKeepInView(panel, open);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !root.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const current = options.find((o) => o.key === value) ?? options[0];
  return (
    <div ref={root} className="relative -ml-2 min-w-0">
      <h1 className="t-display">
        <button
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={name ? `${name}: ${current.label}` : `${current.label}, choose a list`}
          onClick={() => setOpen((o) => !o)}
          className={`press-row flex min-h-11 max-w-full items-center gap-2 rounded-md px-2 active:bg-tint ${open ? 'bg-tint' : ''}`}
        >
          <span className="min-w-0 truncate">{current.label}</span>
          <CaretDown size={24} weight="bold" aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-200 ease-[var(--ease-in-out)] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </h1>
      {open && (
        <div ref={panel} role="group" aria-label="Lists" className="popover-in absolute left-0 top-full z-40 mt-1 w-60 rounded-lg border border-line bg-surface p-1 shadow-lg">
          {options.map(({ key, label, Icon }, i) => (
            <div key={key} className={splitAt === i ? 'mt-1 border-t border-line pt-1' : ''}>
              <button
                type="button"
                aria-pressed={key === current.key}
                onClick={() => { onChange(key); setOpen(false); }}
                className={`btn min-h-12 w-full justify-start gap-3 px-3 ${key === current.key ? 'btn-on' : 'btn-quiet'}`}
              >
                {Icon && <Icon size={20} weight={key === current.key ? 'fill' : 'bold'} aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate text-left">{label}</span>
                {key === current.key && <Check size={16} weight="bold" aria-hidden="true" />}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

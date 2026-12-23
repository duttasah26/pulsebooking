import { useRef } from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';

// A search field with a magnifier and, once something is typed, a button to clear it. `label` is read by screen readers; `placeholder` should end with an ellipsis.
export default function SearchBox({ value, onChange, label, placeholder }) {
  const input = useRef(null);
  return (
    <div className="relative">
      <MagnifyingGlass size={20} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        ref={input}
        type="search"
        name="q"
        className={`field min-h-12 pl-12 lg:min-h-11 [&::-webkit-search-cancel-button]:appearance-none ${value ? 'pr-12' : ''}`}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => { onChange(''); input.current?.focus(); }} className="btn btn-quiet btn-icon animate-fade absolute right-0.5 top-1/2 min-h-11 -translate-y-1/2 text-muted active:-translate-y-1/2 lg:min-h-10">
          <X size={16} weight="bold" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

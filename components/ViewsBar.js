import { useState } from 'react';
import { Check, PencilSimple, Plus, X } from '@phosphor-icons/react';
import { sameParams } from '../lib/viewState';
import { Mark, toneStyle } from './FilterParts';
import DrawCheck from './DrawCheck';

/*
  Saved views and quick filters, inside the Filter & Sort panel (on a phone, the Filter sheet): Standard, the one-tap quick filters,
  and your saved views, as chips that wrap onto more lines. Save names the current filters as a view and Edit shows a delete button
  on each saved view. Views are kept in the database, so they are the same on every device.
    views:   [{ id, name, params }]       current: the params that differ from the screen's defaults
    onApply(view) / onReset() / onSave(name) -> promise of true when saved / onDelete(view)
    quick:   one-tap filters beside Standard: [{ key, label, Icon, on, onToggle, tone? }] (Arriving today, Leaving today ...)
    rows:    full-width rows with icons, like the panel's Show list, for a narrow panel; Standard is then a Reset button under them,
             there only once something has changed. Without it (a phone's sheet) they are chips.
*/
export default function ViewsBar({ views, current, onApply, onReset, onSave, onDelete, loading, quick = [], rows = false }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const changed = Object.keys(current).length > 0;
  const active = views.find((v) => sameParams(v.params, current));
  const chip = (on) => (rows ? `btn min-w-0 flex-1 justify-start px-3 ${on ? 'btn-on' : 'btn-quiet'}` : `btn shrink-0 ${on ? 'chip-on' : ''}`);
  const small = 'btn shrink-0';

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await onSave(name.trim())) {
      setNaming(false);
      setName('');
    }
  };

  return (
    <section aria-label="Saved views and quick filters" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* The chips wrap onto more lines, so none (No phone or email) is ever cut off at the edge or hidden off to the side. */}
        <div className={rows ? 'grid w-full gap-1' : 'flex min-w-0 flex-1 basis-full flex-wrap items-center gap-2 py-1'}>
          {!rows && (
            <button type="button" aria-pressed={!changed} onClick={onReset} className={`${chip(!changed)}`}>
              {!changed && <Check size={14} weight="bold" aria-hidden="true" />}
              Standard
            </button>
          )}
          {quick.map((f) => (rows ? (
            <button key={f.key} type="button" aria-pressed={f.on} onClick={f.onToggle} className={`btn justify-start gap-3 px-3 ${f.on ? 'btn-on' : 'btn-quiet'}`}>
              <f.Icon size={18} weight={f.on ? 'fill' : 'bold'} aria-hidden="true" className="shrink-0" />
              {f.label}
            </button>
          ) : (
            <button
              key={f.key}
              type="button"
              aria-pressed={f.on}
              onClick={f.onToggle}
              className={`btn shrink-0 ${f.on ? (f.tone ? 'font-semibold' : 'btn-on') : ''}`}
              style={toneStyle(f.on, f.tone)}
            >
              {f.tone ? <Mark on={f.on} tone={f.tone} /> : f.on && <DrawCheck size={16} />}
              {f.label}
            </button>
          )))}
          {(views.length > 0 || loading) && <p className="t-group basis-full pt-2">Saved views</p>}
          {loading && <span className="skeleton h-tap w-24 shrink-0 rounded-lg lg:h-9" aria-hidden="true" />}
          {views.map((v) => (
            <span key={v.id} className={`${rows ? 'flex min-w-0' : 'inline-flex shrink-0'} items-stretch`}>
              <button
                type="button"
                aria-pressed={active?.id === v.id}
                onClick={() => onApply(v)}
                className={`${chip(active?.id === v.id)} ${editing ? 'rounded-r-none border-r-0' : ''}`}
              >
                {active?.id === v.id && <Check size={14} weight="bold" aria-hidden="true" />}
                {rows ? <span className="truncate">{v.name}</span> : v.name}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => onDelete(v)}
                  aria-label={`Delete the view ${v.name}`}
                  title={`Delete the view ${v.name}`}
                  className="btn btn-icon btn-danger shrink-0 rounded-l-none"
                >
                  <X size={16} weight="bold" aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
        </div>
        <div className="flex w-full shrink-0 flex-wrap items-center justify-end gap-1 empty:hidden">
          {rows && changed && !naming && <button type="button" className={`${small} btn-quiet mr-auto px-3`} onClick={onReset}>Reset</button>}
          {changed && !active && !naming && (
            <button type="button" className={`${small} btn-quiet`} onClick={() => setNaming(true)} aria-label="Save this view" title="Save these filters as a view">
              <Plus className="ico-turn" size={16} aria-hidden="true" /> Save View
            </button>
          )}
          {views.length > 0 && (
            <button type="button" aria-pressed={editing} onClick={() => setEditing((e) => !e)} className={`${small} btn-quiet`} aria-label={editing ? 'Done editing views' : 'Edit views'} title={editing ? 'Done' : 'Edit or delete views'}>
              <PencilSimple size={16} aria-hidden="true" /> {editing ? 'Done' : 'Edit'}
            </button>
          )}
        </div>
      </div>

      {naming && (
        <form onSubmit={submit} className="animate-fade space-y-2">
          <label htmlFor="view-name" className="block text-[0.9375rem] font-semibold">Name this view</label>
          <input
            id="view-name"
            name="view-name"
            className="field"
            placeholder="Arriving this week"
            value={name}
            maxLength={40}
            autoFocus
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-quiet px-3" onClick={() => { setNaming(false); setName(''); }}>Cancel</button>
            <button type="submit" className="btn btn-soft px-4" disabled={!name.trim()}>Save View</button>
          </div>
        </form>
      )}
    </section>
  );
}

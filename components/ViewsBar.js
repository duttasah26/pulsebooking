import { useState } from 'react';
import { Check, PencilSimple, Plus, X } from '@phosphor-icons/react';
import { sameParams } from '../lib/viewState';
import { Mark, toneStyle } from './FilterParts';
import DrawCheck from './DrawCheck';

/*
  Saved views and quick filters above a list (on a phone, inside the Filter sheet: `stacked`): Standard, the one-tap quick filters,
  and your saved views, as chips that wrap onto more lines. Save names the current filters as a view and Edit shows a delete button
  on each saved view. Views are kept in the database, so they are the same on every device.
    views:   [{ id, name, params }]       current: the params that differ from the screen's defaults
    onApply(view) / onReset() / onSave(name) -> promise of true when saved / onDelete(view)
    quick:   one-tap filters beside Standard: [{ key, label, on, onToggle, tone? }] (Arriving today, Leaving today ...)
*/
export default function ViewsBar({ views, current, onApply, onReset, onSave, onDelete, loading, quick = [], stacked = false }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(false);
  const changed = Object.keys(current).length > 0;
  const active = views.find((v) => sameParams(v.params, current));
  const chip = (on) => `btn shrink-0 ${on ? 'chip-on' : ''}`;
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
      <div className={`flex items-center gap-2 ${stacked ? 'flex-wrap' : ''}`}>
        {/* The chips wrap onto more lines, so none (No phone or email) is ever cut off at the edge or hidden off to the side. */}
        <div className={`flex min-w-0 flex-1 flex-wrap items-center gap-2 py-1 ${stacked ? 'basis-full' : 'sm:justify-center'}`}>
          <button type="button" aria-pressed={!changed} onClick={onReset} className={`${chip(!changed)}`}>
            {!changed && <Check size={14} weight="bold" aria-hidden="true" />}
            Standard
          </button>
          {quick.map((f) => (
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
          ))}
          {(views.length > 0 || loading) && (stacked ? <p className="t-group basis-full pt-2">Saved views</p> : <span aria-hidden="true" className="h-6 w-px shrink-0 bg-line" />)}
          {loading && <span className="skeleton h-tap w-24 shrink-0 rounded-lg lg:h-9" aria-hidden="true" />}
          {views.map((v) => (
            <span key={v.id} className="inline-flex shrink-0 items-stretch">
              <button
                type="button"
                aria-pressed={active?.id === v.id}
                onClick={() => onApply(v)}
                className={`${chip(active?.id === v.id)} ${editing ? 'rounded-r-none border-r-0' : ''}`}
              >
                {active?.id === v.id && <Check size={14} weight="bold" aria-hidden="true" />}
                {v.name}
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
        <div className={`flex shrink-0 items-center gap-1 empty:hidden ${stacked ? 'w-full justify-end' : ''}`}>
          {changed && !active && !naming && (
            <button type="button" className={`${small} btn-quiet`} onClick={() => setNaming(true)} aria-label="Save this view" title="Save these filters as a view">
              <Plus className="ico-turn" size={16} aria-hidden="true" /> <span className={stacked ? '' : 'hidden sm:inline'}>Save View</span>
            </button>
          )}
          {views.length > 0 && (
            <button type="button" aria-pressed={editing} onClick={() => setEditing((e) => !e)} className={`${small} btn-quiet ${stacked ? '' : 'text-muted'}`} aria-label={editing ? 'Done editing views' : 'Edit views'} title={editing ? 'Done' : 'Edit or delete views'}>
              <PencilSimple size={16} aria-hidden="true" /> <span className={stacked ? '' : 'hidden sm:inline'}>{editing ? 'Done' : 'Edit'}</span>
            </button>
          )}
        </div>
      </div>

      {naming && (
        <form onSubmit={submit} className="animate-fade flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
          <label htmlFor="view-name" className="text-[0.9375rem] font-semibold">Name this view</label>
          <input
            id="view-name"
            name="view-name"
            className="field min-w-0 flex-1 basis-48"
            placeholder="For example Arriving this week"
            value={name}
            maxLength={40}
            autoFocus
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
          <button type="button" className="btn btn-quiet px-3" onClick={() => { setNaming(false); setName(''); }}>Cancel</button>
          <button type="submit" className="btn btn-soft px-4" disabled={!name.trim()}>Save View</button>
        </form>
      )}
    </section>
  );
}

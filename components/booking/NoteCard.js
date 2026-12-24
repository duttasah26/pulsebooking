import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Note, PencilSimple, Plus } from '@phosphor-icons/react';
import SaveButton from '../SaveButton';
import RoomNumber from '../RoomNumber';
import { useToast } from '../Toast';
import { api } from '../../lib/useApi';
import { bodyFor } from '../../lib/bulkEdit';
import { success } from '../../lib/haptics';
import { fmtDayMonth } from '../../lib/dates';

// The note of a booking, read or changed on the spot. Each room keeps its own (bookings.notes). The rule above all: words somebody wrote are
// never written over without having been on screen. So a pencil replaces only the text it sits beside; "Add to All Rooms" only adds a new line
// to each room's own note (bulkEdit's noteAdd); and saving first reads the newest copy, and stops if a note changed meanwhile.
// Words typed and not saved are kept for this tab (sessionStorage, one per booking and what is being changed), so closing the sheet does not
// lose them. The field holds its own text, so a live update never writes over it.
//   booking: the open room    mates: every room booked together (just the booking when it is alone)

const clean = (v) => v?.trim() ?? '';
const prefix = (id) => `pulse.noteDraft.${id}.`;
const readDraft = (id) => {
  try {
    const key = Object.keys(sessionStorage).find((k) => k.startsWith(prefix(id)));
    const d = key && JSON.parse(sessionStorage.getItem(key));
    return d?.ids?.length ? d : null;
  } catch {
    return null;
  }
};
const scopeOf = (d) => (d.add ? 'all' : d.ids.join('-'));
const keepDraft = (id, d, keep = true) => {
  try {
    const { text, ids, base, add } = d;
    if (keep) sessionStorage.setItem(prefix(id) + scopeOf(d), JSON.stringify({ text, ids, base, add }));
    else sessionStorage.removeItem(prefix(id) + scopeOf(d));
  } catch {}
};

// Opens downward by its height and fades its contents in; closing is the same, backward. It can be turned round half way.
function Expand({ open, children }) {
  const [mounted, setMounted] = useState(open);
  const [later, setLater] = useState(!open); // only what opens after the sheet has is animated: the sheet opens at its final height
  if (!open && !later) setLater(true);
  const kept = useRef(children); // what was showing, so it is still there while it closes
  if (open) kept.current = children;
  if (open && !mounted) setMounted(true);
  if (!mounted) return null;
  return (
    <div
      {...(open ? {} : { inert: '' })}
      onTransitionEnd={(e) => { if (!open && e.target === e.currentTarget) setMounted(false); }}
      className={`${later ? 'note-open' : ''} grid transition-[grid-template-rows,opacity] ${open ? 'duration-200' : 'duration-150'} ease-[var(--ease-out)] motion-reduce:transition-[opacity] ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      {/* The padding, pulled back by the margin, leaves room for the keyboard's focus ring inside the clipped box. */}
      <div className="-m-1 min-h-0 overflow-hidden p-1">{kept.current}</div>
    </div>
  );
}

export default function NoteCard({ booking: b, mates, onSaved, onEditing }) {
  // The open room first, then by room number.
  const rooms = [...mates].sort((x, y) => (y.id === b.id) - (x.id === b.id) || String(x.room_number).localeCompare(String(y.room_number)) || x.check_in.localeCompare(y.check_in));
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const group = rooms.length > 1;
  const deleted = Boolean(b.deleted_at);
  const several = new Set(rooms.map((r) => r.room_number)).size;
  // A stay split in two has the same room twice: those are "stays", told apart by their first day.
  const split = several < rooms.length;
  const allOf = `all ${rooms.length} ${split ? 'stays' : 'rooms'}`;
  const nameOf = (ids) => {
    if (ids.length === rooms.length) return allOf;
    const nums = ids.map((id) => byId.get(id)).filter(Boolean).map((r) => (split ? `${r.room_number} from ${fmtDayMonth(r.check_in)}` : r.room_number));
    return `${nums.length === 1 ? 'room' : 'rooms'} ${nums.join(', ')}`;
  };

  const [edit, setEdit] = useState(() => (deleted ? null : readDraft(b.id))); // { ids, add, text, base, shape }
  const [byRoom, setByRoom] = useState(false);
  const [phase, setPhase] = useState(''); // '', 'saving', 'saved'
  const [problem, setProblem] = useState(null); // { text, newer?: [ids] }
  const [, redraw] = useState(0);
  const field = useRef(null);
  const actions = useRef(null);
  const opener = useRef(null);
  const busy = useRef(false); // set at once, so a second press in the same frame does nothing
  const owed = useRef(null); // the message with Undo, held until the field closes
  const toast = useToast();

  // What is drawn: one line per thing that has its own pencil.
  const current = () => {
    if (!group) return { mode: 'single', lines: [[b.id]] };
    const own = { mode: 'list', lines: rooms.map((r) => [r.id]), empties: [] };
    if (byRoom) return own;
    const texts = new Map();
    rooms.forEach((r) => texts.set(clean(r.notes), [...(texts.get(clean(r.notes)) ?? []), r.id]));
    if (texts.size === 1) return texts.has('') ? { mode: 'none', lines: [], empties: [] } : { mode: 'shared', lines: [rooms.map((r) => r.id)], empties: [] };
    const empties = texts.get('') ?? [];
    return { mode: 'list', lines: [...texts].filter(([t]) => t).map(([, ids]) => ids), empties: empties.length <= 4 ? empties : [] };
  };
  // While a field is open the lines stay as they were, whatever arrives.
  const shape = edit?.shape ?? current();
  const editing = Boolean(edit);
  const same = (ids) => editing && !edit.add && ids.length === edit.ids.length && ids.every((id) => edit.ids.includes(id));
  const emptyIds = shape.empties ?? [];
  const inPlace = editing && !edit.add && (shape.lines.some(same) || emptyIds.some((id) => same([id])));
  const locked = phase === 'saving' || phase === 'saved';
  // Compared here, on the device: with nothing to change, Save is off and nothing is sent.
  const differs = (d) => (d.add ? d.text.trim() !== '' : d.ids.some((id) => d.text.trim() !== clean(d.base[id])));

  useEffect(() => { onEditing(editing); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Closing the sheet early must not lose the Undo.
  const tell = () => {
    owed.current?.();
    owed.current = null;
  };
  useEffect(() => () => tell(), []);
  // The field grows with its words.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [edit?.text, editing]);

  const start = (ids, add, trigger) => {
    if (editing) return;
    opener.current = trigger;
    const base = Object.fromEntries(ids.map((id) => [id, clean(byId.get(id)?.notes)]));
    // The field exists inside the tap, so a phone opens its keyboard.
    flushSync(() => { setProblem(null); setPhase(''); setEdit({ ids, add, base, text: add ? '' : base[ids[0]], shape: current() }); });
    const el = field.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
    setTimeout(() => actions.current?.scrollIntoView({ block: 'nearest' }), 210); // once it has opened
  };
  const close = () => {
    flushSync(() => { setEdit(null); setPhase(''); setProblem(null); });
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  };
  const stop = () => {
    keepDraft(b.id, edit, false);
    close();
  };
  const type = (text) => {
    const next = { ...edit, text };
    setEdit(next);
    keepDraft(b.id, next, differs(next));
  };

  // The pages hold these very objects (Bookings and Overview keep the ones the sheet was opened with), so they are brought up to date: the
  // open sheet shows the new words and the edit form starts from them.
  const apply = (id, notes) => {
    for (const t of [byId.get(id), b.id === id ? b : null]) if (t) t.notes = notes;
  };
  const patch = (id, notes) => api(`/api/bookings/${id}`, { method: 'PATCH', body: { notes } });
  // All or nothing: if one room fails, the ones already saved are put back.
  const send = async (changes, key) => {
    const done = await Promise.allSettled(changes.map((c) => patch(c.id, c[key])));
    const failed = done.find((d) => d.status === 'rejected');
    if (failed) {
      const back = key === 'to' ? 'from' : 'to';
      const saved = changes.filter((_, i) => done[i].status === 'fulfilled');
      const undone = await Promise.allSettled(saved.map((c) => patch(c.id, c[back])));
      const stuck = saved.filter((_, i) => undone[i].status === 'rejected');
      stuck.forEach((c) => apply(c.id, c[key]));
      const why = failed.reason instanceof TypeError ? 'Check the connection and try again.' : failed.reason.message;
      throw new Error(`Note not saved. ${why}${stuck.length ? ` ${nameOf(stuck.map((c) => c.id))} kept the new note.` : ''}`);
    }
    changes.forEach((c) => apply(c.id, c[key]));
  };

  // The button's word has been read.
  const done = () => {
    close();
    tell();
  };

  const save = async () => {
    if (busy.current || phase || !differs(edit)) return;
    setProblem(null);
    busy.current = true;
    const words = edit.text.trim();
    setPhase('saving');
    const fail = (next) => {
      setPhase('');
      setProblem(next);
      field.current?.focus({ preventScroll: true });
    };
    try {
      const fresh = await Promise.all(edit.ids.map((id) => api(`/api/bookings/${id}`)));
      const newer = edit.add ? [] : fresh.filter((f) => clean(f.notes) !== edit.base[f.id] && clean(f.notes) !== words);
      if (newer.length) {
        newer.forEach((f) => apply(f.id, f.notes));
        // Their words are now on screen under the message, so the next press is a knowing one.
        const next = { ...edit, base: { ...edit.base, ...Object.fromEntries(newer.map((f) => [f.id, clean(f.notes)])) } };
        setEdit(next);
        keepDraft(b.id, next);
        return fail({ text: 'Changed by someone else.', newer: newer.map((f) => f.id) });
      }
      const changes = fresh
        .map((f) => ({ id: f.id, from: f.notes ?? null, to: edit.add ? bodyFor(f, { noteAdd: words }).notes : words || null }))
        .filter((c) => clean(c.from) !== clean(c.to));
      if (!changes.length) {
        // The server already holds these words: nothing to write, so the field just closes.
        fresh.forEach((f) => apply(f.id, f.notes));
        keepDraft(b.id, edit, false);
        return close();
      }
      await send(changes, 'to');
      keepDraft(b.id, edit, false);
      setPhase('saved');
      success();
      const move = async (key) => {
        // Undo and Redo do not write over a note that was changed since either.
        const now = await Promise.all(changes.map((c) => api(`/api/bookings/${c.id}`)));
        const theirs = changes.filter((c, i) => clean(now[i].notes) !== clean(c[key === 'from' ? 'to' : 'from']) && clean(now[i].notes) !== clean(c[key]));
        if (theirs.length) throw new Error(`Not undone. The note for ${nameOf(theirs.map((c) => c.id))} was changed by someone else.`);
        await send(changes, key);
        redraw((n) => n + 1);
        onSaved?.();
      };
      const entry = { label: 'Note edited', undo: () => move('from'), redo: () => move('to') };
      onSaved?.(undefined, entry);
      owed.current = () => toast({ message: 'Note saved', tone: 'done', actionLabel: 'Undo', onAction: () => move('from').catch((err) => toast({ message: err.message, tone: 'problem' })) });
    } catch (err) {
      fail({ text: err.message.startsWith('Note not saved') ? err.message : `Note not saved. ${err instanceof TypeError ? 'Check the connection and try again.' : err.message}` });
    } finally {
      busy.current = false;
    }
  };

  const tags = (ids) => ids.map((id) => {
    const r = byId.get(id);
    return r && (
      <span key={id} className="flex items-center gap-1 text-base">
        <RoomNumber number={r.room_number} />
        {split && <span className="text-muted">{fmtDayMonth(r.check_in)}</span>}
      </span>
    );
  });
  const pencil = (ids) => !deleted && (
    <button type="button" className={`btn btn-quiet btn-icon -my-2 -mr-2 size-11 shrink-0 transition-opacity duration-150 ${editing ? 'invisible opacity-0' : ''}`} aria-label={group ? `Edit note for ${nameOf(ids)}` : 'Edit note'} title="Edit note" onClick={(e) => start(ids, false, e.currentTarget)} disabled={ids.some((id) => id < 0)}>
      <PencilSimple size={20} aria-hidden="true" />
    </button>
  );
  // The words, or the field in their place: the same type on the same spot, so nothing shifts; only the soft fill fades in behind.
  const words = (on, text, label) => (
    <div className={`-mx-2 rounded-md px-2 transition-colors duration-150 ${on ? 'bg-surface-2' : 'bg-transparent'}`}>
      {on ? (
        <textarea
          ref={field}
          aria-label={label}
          rows={1}
          value={edit.text}
          readOnly={locked}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation(); // Escape drops the words, not the sheet
            if (!locked) stop();
          }}
          className="block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-lg leading-7 text-ink caret-accent-text outline-none [overflow-wrap:anywhere] focus:outline-none focus-visible:outline-none"
        />
      ) : (
        <p className="whitespace-pre-wrap text-lg leading-7 [overflow-wrap:anywhere]">{text}</p>
      )}
    </div>
  );
  const buttons = (
    <div ref={actions} data-toast-avoid className="scroll-mb-4 pt-2">
      {problem && (
        <div role="alert" className="animate-fade mb-2 text-base">
          <p className="font-medium text-danger">{problem.text}</p>
          {problem.newer?.map((id) => (
            <p key={id} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {group && <span className="font-semibold">{byId.get(id)?.room_number}: </span>}
              {clean(byId.get(id)?.notes) || 'Note removed'}
            </p>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-quiet" onClick={stop} disabled={locked}>Cancel</button>
        {/* Off until there is something to save, then green. */}
        <SaveButton
          state={phase || 'idle'}
          words={{ idle: 'Save Note', saving: 'Saving', saved: 'Saved' }}
          changed={!editing || locked || differs(edit)}
          onDone={done}
          onClick={save}
          onMouseDown={(e) => e.preventDefault()} // the field keeps the focus, and a phone its keyboard
        />
      </div>
    </div>
  );
  // Every note button is the grey Tool button: 44px tall, one line.
  const BUTTON = 'btn min-h-11 whitespace-nowrap';
  const addOne = (id, inCard) => (
    <button type="button" className={`${BUTTON} ${inCard ? '-my-1 px-4' : 'w-full px-2'}`} aria-label={group ? `Add note for ${nameOf([id])}` : undefined} onClick={(e) => start([id], false, e.currentTarget)} disabled={editing || id < 0}>
      <Plus className="ico-still" size={20} aria-hidden="true" /> Add Note
    </button>
  );
  // The buttons at the foot of a card for several rooms. No notes: all rooms, or room by room. One shared note: only the way to split it
  // (its pencil changes all). Different notes: add the same words below each.
  const kinds = new Set(rooms.map((r) => clean(r.notes)));
  const noNotes = kinds.size === 1 && kinds.has('');
  const addAll = (label, plus) => (
    <button type="button" className={`${BUTTON} flex-1 basis-0 px-0`} aria-label={plus ? undefined : `Add note to ${allOf}`} onClick={(e) => start(rooms.map((r) => r.id), true, e.currentTarget)} disabled={editing || rooms.some((r) => r.id < 0)}>
      {plus && <Plus className="ico-still" size={20} aria-hidden="true" />}
      {label}
    </button>
  );
  const toggle = (label, name) => (
    <button type="button" className={`${BUTTON} flex-1 basis-0 px-0`} aria-label={name} aria-expanded={byRoom} onClick={() => setByRoom((v) => !v)} disabled={editing}>{label}</button>
  );
  const roomButtons = () => !deleted && (
    <Expand open={!editing}>
      <div className="flex gap-2 pt-4">
        {noNotes ? (
          <>
            {addAll('All Rooms')}
            {byRoom ? toggle('Hide Rooms') : toggle('By Room', 'Add note by room')}
          </>
        ) : kinds.size === 1 ? toggle(byRoom ? 'Hide Rooms' : 'Note by Room') : addAll(`Add to ${split ? 'All Stays' : 'All Rooms'}`, true)}
      </div>
    </Expand>
  );
  // The field that is not in any line's place: adding to every room (or words whose line is gone).
  const apart = (
    <Expand open={editing && !inPlace}>
      {editing && !inPlace && (
        <div className="pt-2">
          {group && <p className="mb-1 text-base font-semibold">{edit.add ? `Add to ${allOf}` : `Note for ${nameOf(edit.ids)}`}</p>}
          {words(true, '', edit.add ? `Add to ${allOf}` : 'Note')}
          {buttons}
        </div>
      )}
    </Expand>
  );

  const bare = shape.mode === 'none' || (shape.mode === 'single' && !clean(b.notes) && !editing);
  if (bare && deleted) return null;
  if (bare && !group) return addOne(b.id, false);

  // The same edge and padding as the dates card beside it. While writing the edge only goes clear, so nothing moves.
  const card = `rounded-lg border bg-surface p-4 ${editing ? 'border-transparent' : 'border-line'}`;
  const heading = shape.mode === 'none' ? 'Add Note' : shape.mode === 'single' ? 'Note' : shape.mode === 'shared' ? `Note for ${allOf}` : byRoom ? 'Note by Room' : 'Notes';
  const one = shape.mode === 'single' || shape.mode === 'shared';
  return (
    <section aria-labelledby="booking-note" className={card}>
      <div className="flex items-center justify-between gap-2">
        <h4 id="booking-note" className="flex items-center gap-2 text-base font-semibold">
          <Note size={20} weight="fill" aria-hidden="true" className="shrink-0" /> {heading}
        </h4>
        {one && pencil(shape.lines[0])}
      </div>
      {one && (
        <div className="mt-1">
          {words(same(shape.lines[0]), clean(byId.get(shape.lines[0][0])?.notes), group ? `Note for ${allOf}` : 'Note')}
          <Expand open={same(shape.lines[0])}>{same(shape.lines[0]) && buttons}</Expand>
        </div>
      )}
      {shape.mode === 'list' && (
        <Expand open>
          <ul className="divide-y divide-line">
            {shape.lines.map((ids) => {
              const text = clean(byId.get(ids[0])?.notes);
              const on = same(ids);
              return (
                <li key={ids.join('-')} className="py-2">
                  {/* While writing, the title takes the room numbers' place, so the words under it stay where they were. */}
                  <div className="flex min-h-7 items-center justify-between gap-2">
                    {on ? <p className="min-w-0 text-base font-semibold">Note for {nameOf(ids)}</p> : (
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="sr-only">{nameOf(ids)}</span>
                        {tags(ids)}
                      </span>
                    )}
                    {text || on ? pencil(ids) : !deleted && addOne(ids[0], true)}
                  </div>
                  {(text || on) && <div className="mt-1">{words(on, text, `Note for ${nameOf(ids)}`)}</div>}
                  <Expand open={on}>{on && buttons}</Expand>
                </li>
              );
            })}
            {emptyIds.length > 0 && !deleted && (
              <li className="py-2">
                <ul className="flex flex-wrap gap-x-4 gap-y-2">
                  {emptyIds.filter((id) => !same([id])).map((id) => (
                    <li key={id} className="flex items-center gap-1">{tags([id])}{addOne(id, true)}</li>
                  ))}
                </ul>
                {emptyIds.filter((id) => same([id])).map((id) => (
                  <div key={id}>
                    <p className="mt-1 text-base font-semibold">Note for {nameOf([id])}</p>
                    <div className="mt-1">{words(true, '', `Note for ${nameOf([id])}`)}</div>
                    {buttons}
                  </div>
                ))}
              </li>
            )}
          </ul>
        </Expand>
      )}
      {group && roomButtons()}
      {apart}
    </section>
  );
}

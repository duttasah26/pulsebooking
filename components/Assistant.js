import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowCounterClockwise, Bed, CalendarBlank, ChatCircleDots, Moon, Note, PaperPlaneTilt, Plus, Sparkle, X } from '@phosphor-icons/react';
import { CheckInIcon } from './StayIcons';
import { api, useApi } from '../lib/useApi';
import { useSettings } from './SettingsProvider';
import { roomShade } from '../lib/colors';
import { useMediaQuery } from '../lib/useMediaQuery';
import AnswerPart from './assistant/AnswerPart';

// Whatever opens it (the top bar, the header search on a phone, the calendar's tool pane) sends this event.
export const OPEN_ASSISTANT = 'pulse:assistant';

const SUGGESTIONS = [
  { Icon: CheckInIcon, text: 'Who is arriving today?' },
  { Icon: Note, text: 'Any notes for today?' },
  { Icon: Bed, text: 'Which rooms are free this weekend?' },
  { Icon: Moon, text: 'How many nights are booked this month?' },
  { Icon: CalendarBlank, text: 'Which days are quiet next month?' },
  { Icon: Plus, text: 'Book two rooms for a guest' },
];

// A line of an answer with the room numbers drawn as chips in their floor colour (the same colours as the calendar) and **bold** kept
// bold. Only numbers that really are rooms become chips, so "120 nights" stays plain text.
function Words({ text, numbers, settings }) {
  return text.split(/(\*\*[^*]+\*\*|\b\d{3}\b)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i} className="font-semibold"><Words text={part.slice(2, -2)} numbers={numbers} settings={settings} /></strong>;
    if (/^\d{3}$/.test(part) && numbers.has(part)) {
      const shade = roomShade({ number: part }, settings);
      return (
        <span key={i} className="mx-0.5 inline-block rounded-sm px-1 font-mono font-semibold leading-6" style={{ backgroundColor: shade.fill, boxShadow: `inset 0 0 0 1px ${shade.edge}` }}>
          {part}
        </span>
      );
    }
    return part;
  });
}

// An answer: paragraphs, and lines that start with a dash, a star or a number as a list.
function Answer({ text, rooms }) {
  const { settings } = useSettings();
  const numbers = new Set((rooms ?? []).map((r) => String(r.number)));
  const blocks = [];
  for (const line of text.split('\n')) {
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    const last = blocks.at(-1);
    if (item && last?.list) last.list.push(item[1]);
    else if (item) blocks.push({ list: [item[1]] });
    else if (line.trim()) blocks.push({ line: line.trim() });
  }
  return blocks.map((b, i) => (b.list ? (
    <ul key={i} className="list-disc space-y-1 pl-6 marker:text-muted">{b.list.map((t, k) => <li key={k}><Words text={t} numbers={numbers} settings={settings} /></li>)}</ul>
  ) : <p key={i}><Words text={b.line} numbers={numbers} settings={settings} /></p>));
}

// Every change is offered first ("Shall I book it?"): the answer is then one tap.
const ASKS = /\b(shall i|should i|do you want me|would you like me|go ahead|is that right|confirm)\b[^?]*\?\s*$/i;

// The part of the screen the keyboard leaves free, so on a phone the box to type in always stands on top of it.
function useFreeScreen(on) {
  const [box, setBox] = useState(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) return undefined;
    const read = () => setBox({ top: vv.offsetTop, height: vv.height });
    read();
    vv.addEventListener('resize', read);
    vv.addEventListener('scroll', read);
    return () => {
      vv.removeEventListener('resize', read);
      vv.removeEventListener('scroll', read);
      setBox(null);
    };
  }, [on]);
  return box;
}

/*
  The chat assistant. On an upright phone it fills the screen; elsewhere it is a panel under the button that opened it.
  It answers questions about rooms and bookings from the database (see pages/api/assistant.js); it can read everything and, after you say yes to a summary, change it (book, move, edit, delete, merge); every change can be undone. The conversation is kept while you move between pages, and the Reset button clears it.
*/
export default function Assistant() {
  const router = useRouter();
  const { pathname } = router;
  const wide = useMediaQuery('(min-width: 1024px)');
  const upright = useMediaQuery('(max-width: 767px) and (min-height: 501px)');
  // On the calendar (wide screens) the launcher is in the tool pane, so the panel opens beside it.
  const railLaunch = pathname === '/' && wide;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // { role: 'user' | 'assistant', text, part?, shown?, choices?, error?, retry? } (part: lib/assistantParts.js; shown: the part in words, for the model)
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef(null);
  const asked = useRef(null); // the last question
  const input = useRef(null);
  const panel = useRef(null);
  const free = useFreeScreen(open && upright);
  const rooms = useApi(open ? '/api/rooms?all=1' : null); // to know which numbers are rooms

  useEffect(() => {
    // A list can be taller than the panel: then its question goes to the top, so it is read from the start.
    // A change goes to the bottom, where its buttons are. Only the list itself scrolls (scrollIntoView would push the header away too).
    const list = scroller.current;
    if (!list) return;
    const part = messages.at(-1)?.part;
    const top = part && part.type !== 'confirm' && asked.current;
    list.scrollTop = top ? list.scrollTop + top.getBoundingClientRect().top - list.getBoundingClientRect().top - 16 : list.scrollHeight;
  }, [messages, busy, open, free]);
  // The box grows with what is typed, up to four lines.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, el.scrollHeight + 2)}px`;
  }, [draft, open]);
  useEffect(() => {
    if (!open) return;
    // With a mouse the box is ready to type in. On a touch screen focusing it would pop the keyboard over the panel before
    // anything is asked, so the panel itself takes focus and the keyboard opens only when the box is tapped.
    if (matchMedia('(pointer: fine)').matches) input.current?.focus();
    else panel.current?.focus();
  }, [open]);
  useEffect(() => {
    const toggle = () => setOpen((o) => !o);
    window.addEventListener(OPEN_ASSISTANT, toggle);
    return () => window.removeEventListener(OPEN_ASSISTANT, toggle);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = async (text, before = messages) => {
    const clean = text.trim();
    if (!clean || busy) return;
    const next = [...before.filter((m) => !m.error), { role: 'user', text: clean }];
    setMessages(next);
    if (text === draft) setDraft(''); // a tapped question leaves what was being typed
    setBusy(true);
    try {
      const { reply, booked, part, shown, choices } = await api('/api/assistant', { method: 'POST', body: { messages: next.map(({ role, text, shown }) => ({ role, text: shown ? `${text}\n${shown}` : text })) } });
      if (booked) window.dispatchEvent(new Event('pulse:bookings-changed')); // the calendar reloads at once to show what was just booked
      setMessages([...next, { role: 'assistant', text: reply, part, shown, choices }]);
    } catch (err) {
      setMessages([...next, { role: 'assistant', text: err.message, error: true }]);
    }
    setBusy(false);
  };

  // The button of a change that waits for a yes: the server runs exactly what the card shows.
  const accept = async (part, before = messages) => {
    if (busy) return;
    const next = [...before.filter((m) => !m.error), { role: 'user', text: part.yes }];
    setMessages(next);
    setBusy(true);
    try {
      const { reply, booked, shown } = await api('/api/assistant', { method: 'POST', body: { confirm: part.action } });
      if (booked) window.dispatchEvent(new Event('pulse:bookings-changed'));
      setMessages([...next, { role: 'assistant', text: reply, shown }]);
    } catch (err) {
      setMessages([...next, { role: 'assistant', text: err.message, error: true, retry: () => accept(part, before) }]);
    }
    setBusy(false);
  };
  const refuse = () => setMessages([...messages, { role: 'user', text: 'No' }, { role: 'assistant', text: 'Nothing was changed.' }]);
  // A booking opens on the calendar and a guest in the guest book; on a phone the assistant fills the screen, so it steps aside.
  const goTo = (path) => {
    if (!wide) setOpen(false);
    router.push(path);
  };

  if (!open) return null;

  const last = messages.at(-1);
  const asks = !busy && last?.role === 'assistant' && !last.error && !last.part && ASKS.test(last.text);
  // Send the last question again (its failed answer is dropped by send).
  const again = () => {
    const question = messages.findLast((m) => m.role === 'user');
    setMessages((all) => all.slice(0, all.lastIndexOf(question)));
    send(question.text, messages.slice(0, messages.lastIndexOf(question)));
  };
  const place = upright
    ? 'inset-x-0 top-0 h-dvh pt-[var(--app-top)] animate-step'
    : `popover-in h-[min(40rem,calc(100dvh-5.5rem))] w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-line shadow-lg ${railLaunch ? 'bottom-4 left-24 !origin-bottom-left' : 'right-4 top-[calc(3.5rem+var(--app-top)+0.5rem)] !origin-top-right short:top-2 short:h-[calc(100dvh-1rem)]'}`;

  return (
    <section
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-label="Assistant"
      style={free ? { top: free.top, height: free.height } : undefined}
      className={`fixed z-[45] flex flex-col overflow-hidden bg-surface outline-none ${place}`}
    >
      <header className="flex min-h-bar items-center gap-2 border-b border-line py-1 pl-4 pr-2">
        <h2 className="t-headline flex min-w-0 flex-1 items-center gap-2">
          <ChatCircleDots size={24} weight="fill" aria-hidden="true" className="shrink-0 text-accent-text" />
          Assistant
        </h2>
        {messages.length > 0 && (
          <button type="button" className="btn btn-quiet btn-icon" disabled={busy} onClick={() => setMessages([])} aria-label="Start a new chat" title="Start a new chat">
            <ArrowCounterClockwise size={20} weight="bold" aria-hidden="true" />
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-icon" onClick={() => setOpen(false)} aria-label="Close the assistant">
          <X size={20} weight="bold" aria-hidden="true" />
        </button>
      </header>

      <div ref={scroller} className="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4 text-base leading-6" aria-live="polite">
        {messages.length === 0 && (
          <ul aria-label="Questions to try" className="divide-y divide-line overflow-hidden rounded-lg border border-line">
            {SUGGESTIONS.map(({ Icon, text }) => (
              <li key={text}>
                <button type="button" className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left font-medium transition-colors duration-150 hover:bg-surface-2 active:bg-tint" onClick={() => send(text)}>
                  <Icon size={20} weight="bold" aria-hidden="true" className="shrink-0 text-accent-text" />
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* What you asked sits in a tinted bubble at the right; an answer is plain text across the panel, easy to read. */}
        {messages.map((m, i) => (m.role === 'user' ? (
          <p key={i} ref={i >= messages.length - 2 ? asked : undefined} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-lg bg-accent-soft px-4 py-2 [overflow-wrap:anywhere]">{m.text}</p>
        ) : m.error ? (
          <div key={i} role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-danger-soft py-2 pl-4 pr-2">
            <p className="min-w-0 text-danger [overflow-wrap:anywhere]">{m.text}</p>
            <button type="button" className="btn min-h-tap shrink-0" onClick={m.retry ?? again}>Try Again</button>
          </div>
        ) : (
          <div key={i} className="space-y-2 [overflow-wrap:anywhere]">
            <Answer text={m.text} rooms={rooms.data} />
            {m.part && <AnswerPart part={m.part} live={i === messages.length - 1 && !busy} onOpen={goTo} onYes={() => accept(m.part)} onNo={refuse} />}
          </div>
        )))}
        {!busy && last?.choices && (
          <div role="group" aria-label="Answers" className="flex flex-wrap gap-2">
            {last.choices.map((c) => <button key={c} type="button" className="btn min-h-tap max-w-full whitespace-normal text-left" onClick={() => send(c)}>{c}</button>)}
          </div>
        )}
        {asks && !last.choices && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary min-h-tap flex-1" onClick={() => send('Yes')}>Yes</button>
            <button type="button" className="btn min-h-tap flex-1" onClick={() => send('No')}>No</button>
          </div>
        )}
        {busy && (
          <p role="status" className="flex items-center gap-2">
            <Sparkle size={20} weight="fill" aria-hidden="true" className="thinking-icon shrink-0 text-muted" />
            <span className="thinking">Thinking…</span>
          </p>
        )}
      </div>

      <form
        className={`flex items-end gap-2 border-t border-line p-3 ${upright && !(free && free.height < window.innerHeight - 100) ? 'pb-[calc(0.75rem+var(--app-bottom))]' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          ref={input}
          name="question"
          rows={1}
          className="field min-h-12! resize-none leading-6"
          style={{ paddingBlock: 11 }} // one line is 48px, like the send button
          aria-label="Your question"
          placeholder="Ask, or say what to book…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send(draft);
          }}
          enterKeyHint="send"
          autoComplete="off"
          maxLength={500}
        />
        <button type="submit" className="btn btn-primary btn-icon size-12! shrink-0" disabled={busy || !draft.trim()} aria-label="Send">
          <PaperPlaneTilt size={20} weight="fill" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}

import { Buildings, Envelope, GitMerge, Phone } from '@phosphor-icons/react';
import { fmtDayMonthYear } from '../../lib/dates';

// The columns a view can show or hide. The guest's name is always there.
export const GUEST_COLUMNS = [
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['organization', 'Organization'],
  ['stays', 'Stays'],
];

// One guest in the list: name, contact lines, and how many stays (with the last one) so same-name guests can be told apart.
// A guest that looks like another one (same name once spaces and capitals are ignored) is marked, with a Merge button that
// only opens the merge screen: nothing is merged until the person at the desk says so there.
// On a phone the row is 72px: initials, name, ONE line (phone, else email, else company) and the number of stays. The company and
// latest stay are on the guest's sheet. A search that matched something not shown puts that on the line instead.
// Up to two initials, the way a contact card shows a person with no photo.
const initials = (name = '') => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// The searched words, marked where they are.
function Marked({ text, find }) {
  const at = find ? text.toLowerCase().indexOf(find) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[4px] bg-accent-soft text-ink">{text.slice(at, at + find.length)}</mark>
      {text.slice(at + find.length)}
    </>
  );
}

// The phone row's one line: [icon, words].
function lineFor(g, show, find) {
  const fields = [['phone', Phone, g.phone], ['email', Envelope, g.email], ['organization', Buildings, g.organization]].filter(([, , v]) => v);
  if (find && !g.name.toLowerCase().includes(find)) {
    const hit = fields.find(([, , v]) => v.toLowerCase().includes(find));
    // Initials of a company ("ZB") match it without the letters standing together anywhere.
    const short = initials(g.organization ?? '').toLowerCase() === find.replace(/\s+/g, '') && fields.find(([k]) => k === 'organization');
    if (hit || short) return (hit || short).slice(1);
  }
  const first = fields.find(([k]) => show(k));
  if (first) return first.slice(1);
  return fields.length ? null : [null, 'No phone or email'];
}

export default function GuestRow({ g, index = 0, onOpen, hidden = [], density = 'roomy', duplicate = false, onMerge, current = false, phone = false, find = '' }) {
  const show = (key) => !hidden.includes(key);
  const roomy = density !== 'compact';
  const noContact = !g.phone && !g.email && !g.organization;
  const anyLine = (show('phone') && g.phone) || (show('email') && g.email) || (show('organization') && g.organization) || noContact;
  const line = phone ? lineFor(g, show, find) : null;
  const stays = <><span className="font-mono font-semibold text-ink">{g.stays}</span> {Number(g.stays) === 1 ? 'stay' : 'stays'}</>;
  const badge = duplicate && <span className="shrink-0 rounded-sm bg-bar px-2 text-[0.9375rem] font-semibold text-on-ink">Same person?</span>;
  return (
    <li style={{ '--i': index }} className={`row-in flex items-stretch [content-visibility:auto] ${roomy ? '[contain-intrinsic-size:auto_4.5rem]' : '[contain-intrinsic-size:auto_2.75rem]'}`}>
      <button
        type="button"
        data-row
        data-open={current ? '' : undefined}
        onClick={() => onOpen(g.id)}
        className={`sheet-row flex min-w-0 flex-1 items-center gap-3 text-left hover:bg-surface-2 ${phone ? `px-4 ${roomy ? 'min-h-[4.5rem] py-3' : 'min-h-14 py-1'}` : `px-4 sm:gap-4 md:px-6 ${roomy ? 'min-h-[4.5rem] py-3' : 'min-h-11 py-1'}`}`}
      >
        <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-md bg-surface-2 font-semibold text-muted ${phone ? (roomy ? 'size-11 text-base' : 'size-8 text-[0.9375rem]') : roomy ? 'size-10 text-base' : 'size-7 text-sm'}`}>{initials(g.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`min-w-0 [overflow-wrap:break-word] ${phone ? 't-headline' : 'text-[1.0625rem] font-semibold sm:truncate'}`}><Marked text={g.name} find={find} /></span>
            {!phone && badge}
          </span>
          {phone && duplicate && <span className="flex h-6 items-center">{badge}</span>}
          {phone && !duplicate && line && (
            <span className="flex min-w-0 items-center gap-1 text-base leading-6 text-muted">
              <span className="min-w-0 [overflow-wrap:anywhere]"><Marked text={line[1]} find={find} /></span>
            </span>
          )}
          {!phone && anyLine && (
            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-4 text-[0.9375rem] text-muted">
              {show('phone') && g.phone && <span className="flex items-center gap-1 whitespace-nowrap"><Phone size={16} aria-hidden="true" /><Marked text={g.phone} find={find} /></span>}
              {show('email') && g.email && <span className="flex min-w-0 items-center gap-1"><Envelope size={16} aria-hidden="true" className="shrink-0" /><span className="min-w-0 [overflow-wrap:break-word] sm:truncate"><Marked text={g.email} find={find} /></span></span>}
              {show('organization') && g.organization && <span className="flex min-w-0 items-center gap-1"><Buildings size={16} aria-hidden="true" className="shrink-0" /><span className="min-w-0 [overflow-wrap:break-word] sm:truncate"><Marked text={g.organization} find={find} /></span></span>}
              {noContact && <span>No phone or email</span>}
            </span>
          )}
        </span>
        {show('stays') && (phone ? (
          <span className="shrink-0 whitespace-nowrap text-[0.9375rem] text-muted">{stays}</span>
        ) : (
          <span className="hidden shrink-0 text-right text-[0.9375rem] sm:block">
            <span className="block">{stays}</span>
            {g.last_check_in && <span className="block text-muted">last {fmtDayMonthYear(g.last_check_in)}</span>}
          </span>
        ))}
      </button>
      {duplicate && onMerge && (
        <button type="button" className={`btn btn-sm shrink-0 self-center max-lg:min-h-11 max-lg:min-w-11 ${phone ? 'mr-2' : 'm-3'}`} onClick={() => onMerge(g)} aria-label={`Merge ${g.name} with the guest that looks the same`}>
          <GitMerge size={16} aria-hidden="true" /> <span className="hidden sm:inline">Merge</span>
        </button>
      )}
    </li>
  );
}

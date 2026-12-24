import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRubberBand } from '../lib/useRubberBand';
import Head from 'next/head';
import Image from 'next/image';
import Link from 'next/link';
import ThemeToggle from './ThemeToggle';
import { useRouter } from 'next/router';
import { askNewBooking } from '../lib/newBooking';
import IndiaClock from './IndiaClock';
import GlobalSearch from './GlobalSearch';
import { OPEN_ASSISTANT } from './Assistant';
import MenuDrawer from './MenuDrawer';
import NotificationBell from './NotificationBell';
import { CalendarBlank, ChatCircleDots, GearSix, List, ListBullets, Plus, SquaresFour, UserCircle, Users } from '@phosphor-icons/react';

// The four places staff work in, named in words on every screen wide enough for them.
const PLACES = [
  { href: '/', label: 'Calendar', Icon: CalendarBlank },
  { href: '/bookings', label: 'Bookings', Icon: ListBullets },
  { href: '/guests', label: 'Guests', Icon: Users },
  { href: '/overview', label: 'Overview', Icon: SquaresFour },
];
// Settings and the signed-in account sit apart, at the far right, as they are visited rarely.
const UTILITY = [
  { href: '/settings', label: 'Settings', Icon: GearSix },
  { href: '/settings?tab=account', label: 'Account', Icon: UserCircle },
];
// Its labels are capped by the window's width, so Extra large text never runs them into each other on a small phone.
// The phone's tab bar holds four places around New Booking, the main action of the whole app. Settings is in the burger menu.
const TABS = [...PLACES.slice(0, 2), null, ...PLACES.slice(2)]; // null: the New Booking button's slot in the middle

// The header search sits in the middle of the window, however wide what is left and right of it: the narrower side is padded
// to match the wider one. If that would leave the search under 280px, it is centred between its neighbours instead.
const SEARCH_MIN = 280;
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
function useCentred(ref, page) {
  useIsoLayoutEffect(() => {
    const wrap = ref.current;
    if (!wrap) return undefined;
    const bar = wrap.parentElement;
    const place = () => {
      const all = [...bar.children];
      const at = all.indexOf(wrap);
      const before = all.slice(0, at).filter((el) => el.offsetWidth).at(-1);
      const after = all.slice(at + 1).find((el) => el.offsetWidth);
      if (!before || !after) return;
      const width = document.documentElement.clientWidth;
      const gap = parseFloat(getComputedStyle(bar).columnGap) || 0;
      const left = before.getBoundingClientRect().right;
      const right = width - after.getBoundingClientRect().left;
      const side = Math.max(left, right);
      const fits = width - 2 * (side + gap) >= SEARCH_MIN;
      wrap.style.paddingLeft = fits ? `${side - left}px` : '';
      wrap.style.paddingRight = fits ? `${side - right}px` : '';
      wrap.style.visibility = 'visible'; // hidden until placed, so it is never seen off centre and then moving
    };
    place();
    const seen = new ResizeObserver(place);
    [bar, ...bar.children].filter((el) => el !== wrap).forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [ref, page]);
}

// wide: the calendar and the Overview use the full screen width; Bookings, Guests and Settings stay in a readable, centred column.
// `at`: the page this stands for, where it is not the address (the sign-in page's picture of the calendar).
export default function Layout({ title, wide = false, at, children }) {
  const max = wide ? 'max-w-none' : 'max-w-[1280px]';
  const router = useRouter();
  const { query } = router;
  const pathname = at ?? router.pathname;
  // Settings and Account are two tabs of one page, so the current tab says which of the two is lit.
  const here = pathname === '/settings' ? (query.tab === 'account' ? '/settings?tab=account' : '/settings') : pathname;
  const [menu, setMenu] = useState(false); // the burger menu of an upright phone
  // Pages that scroll give a little past their ends. Not the calendar, whose page is locked. Only <main> moves, never the bars.
  const main = useRef(null);
  const bands = pathname !== '/';
  useRubberBand(main, { axis: bands ? 'y' : null });
  const searched = pathname === '/' || pathname === '/overview';
  const search = useRef(null);
  useCentred(search, pathname);

  return (
    <>
      <Head>
        <title>{title ? `${title} | Pulse Rooms` : 'Pulse Rooms'}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="icon" href="/icon.png" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </Head>

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-base focus:font-semibold focus:shadow-lg"
      >
        Skip to Main Content
      </a>

      <header className="nav-still sticky top-0 z-30 border-b pt-[var(--app-top)] border-line bg-surface/95 backdrop-blur-sm">
        <div className={`mx-auto flex h-bar short:h-12 ${max} items-center gap-2 px-safe md:gap-4`}>
          {/* An upright phone: the burger opens the menu of quick places (MenuDrawer), as in a native app. */}
          <button type="button" className="btn btn-quiet btn-icon -ml-2 hidden shrink-0 text-ink upright:inline-flex" aria-label="Menu" aria-haspopup="dialog" aria-expanded={menu} onClick={() => setMenu(true)}>
            <List size={24} weight="bold" />
          </button>

          {/* On an upright phone with the header search, the brand mark sits inside the search instead (like a native app's search bar). */}
          <Link href="/" className={`flex min-h-11 shrink-0 items-center rounded-md ${pathname === '/' || pathname === '/overview' ? 'upright:hidden' : ''}`} aria-label="The Pulse Newtown, Rooms: go to the calendar">
            <Image src="/Pulse-Logo_Final.webp" alt="" width={744} height={380} priority className="h-8 w-auto" />
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-1 md:flex short:flex">
            {PLACES.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={here === href ? 'page' : undefined}
                title={label}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-[0.9375rem] transition-colors duration-150 short:px-3 ${
                  here === href ? 'bg-tint font-semibold text-ink' : 'font-medium text-muted hover:bg-tint hover:text-ink'
                }`}
              >
                <Icon size={20} weight={here === href ? 'fill' : 'bold'} className="hidden lg:block short:block" />
                <span className="short:sr-only">{label}</span>
              </Link>
            ))}
          </nav>

          {/* The header search is on the calendar page (and, on an upright phone, the Overview too): Bookings and Guests have their
              own, and Settings has nothing to search. A phone held sideways has no room for it beside the four places. */}
          {searched && (
            <div ref={search} className={`invisible min-w-0 flex-1 justify-center short:hidden ${pathname === '/' ? 'flex' : 'flex md:hidden'}`}>
              <div className="w-full max-w-2xl upright:[&_input]:text-base">
                <GlobalSearch />
              </div>
            </div>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-2 upright:-mr-2 upright:[&_.btn-icon_svg]:size-6">
            <IndiaClock />
            <span aria-hidden="true" className="hidden h-6 w-px bg-line lg:block" />
            <div className="flex items-center gap-1">
            {/* An upright phone changes the theme in Settings: the header gives this room to the search. */}
            <span className="hidden md:contents short:contents"><ThemeToggle /></span>
            {UTILITY.map(({ href, label, Icon }) => (
              <Fragment key={href}>
              {/* The bell sits just left of the account (profile) icon, on every screen size. */}
              {href.includes('account') && <NotificationBell />}
              <Link
                href={href}
                aria-label={label}
                title={label}
                aria-current={here === href ? 'page' : undefined}
                className={`btn btn-quiet btn-icon hidden md:inline-flex ${href.includes('account') ? 'short:hidden!' : 'short:inline-flex'} ${here === href ? 'text-ink' : 'text-muted'}`}
              >
                <Icon size={20} weight={here === href ? 'fill' : 'bold'} />
              </Link>
              </Fragment>
            ))}
            {/* The assistant opens from here, never from a button floating over the page; the calendar on a computer has it in its tool pane. An upright phone
                with the header search has it inside the search box instead (GlobalSearch), so the bell ends the bar. */}
            <button type="button" className={`btn btn-quiet btn-icon text-muted ${pathname === '/' ? 'lg:hidden' : ''} ${searched ? 'upright:hidden' : ''}`} onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT))} aria-label="Ask the assistant" title="Ask about rooms and bookings">
              <ChatCircleDots size={20} weight="bold" />
            </button>
            </div>
          </div>
        </div>
      </header>
      {menu && <MenuDrawer onClose={() => setMenu(false)} />}

      {/* animate-fade: the page content fades in quickly each time a page opens or reloads, instead of popping in as it is drawn and then filled. */}
      <main ref={main} id="main" tabIndex={-1} className={`${bands ? 'upright:min-h-[calc(100dvh-3.5rem-var(--app-top)-1px)]' : ''} animate-fade mx-auto ${max} px-safe pb-[calc(var(--tabbar)+var(--app-bottom)+1rem)] pt-4 outline-none md:pb-4 md:pt-4 short:pb-3 short:pt-2`}>{children}</main>

      {/* Phone tab bar: four places and, in the middle, New Booking as a green block standing 12px proud of the bar. A filled symbol and
          an emerald label mark the place you are on. */}
      <nav
        aria-label="Main"
        data-tabbar
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[1fr_1fr_1.4fr_1fr_1fr] border-t border-line bg-surface/95 pb-[var(--app-bottom)] backdrop-blur-sm md:hidden short:hidden"
      >
        {TABS.map((tab) => {
          if (!tab) {
            return (
              // Same box as the tabs, so its label sits on their baseline; the block reaches 13px above it (12px past the top edge).
              <button key="new" type="button" onClick={() => askNewBooking(router)} className="press-still relative flex h-tabbar flex-col items-center justify-end whitespace-nowrap pb-2 text-[length:min(0.8125rem,4.1vw)] font-semibold leading-4 text-accent-text">
                <span aria-hidden="true" className="tab-new absolute -top-[13px] left-1/2 grid -translate-x-1/2 place-items-center bg-accent text-accent-ink">
                  <Plus size={28} weight="bold" />
                </span>
                New Booking
              </button>
            );
          }
          const { href, label, Icon } = tab;
          const active = here === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`group press-row flex h-tabbar flex-col items-center justify-end gap-1 pb-2 text-[length:min(0.8125rem,4.1vw)] leading-4 ${active ? 'font-semibold text-accent-text' : 'font-medium text-muted'}`}
            >
              {/* The icon dips under the thumb and settles back when the finger lifts. */}
              <span className="flex transition-[scale] duration-150 ease-out group-active:scale-[0.86] motion-reduce:transition-none motion-reduce:group-active:scale-100">
                <Icon size={24} weight={active ? 'fill' : 'bold'} />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}

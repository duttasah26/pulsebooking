import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Image from 'next/image';
import { useRouter } from 'next/router';
import SignInForm from '../components/ui/sign-in-form';
import HotelFront from '../components/ui/HotelFront';
import Layout from '../components/Layout';
import PageSkeleton from '../components/calendar/PageSkeleton';
import { paintThemeColor } from '../lib/theme';
import { prefetchApi } from '../lib/useApi';
import { addDays, addMonths, monthStart, today } from '../lib/dates';

// Signed in (ms; the pictures are timed in styles/login.css). The app is fetched as soon as the password is accepted and takes over
// when the view is through the door, so a fast server does not cut the way in and a slow one does not add to it.
const SWITCH_AT = 700;
const SWITCH_AT_STILL = 150; // reduced motion: after the fade

// The app's code and the first things the calendar asks for.
function fetchAhead(router, to) {
  router.prefetch(to);
  window.dispatchEvent(new Event('pulse:data-changed')); // the settings, asked for again now that there is a session
  if (to !== '/') return;
  prefetchApi('/api/rooms');
  prefetchApi(`/api/bookings?from=${addDays(today(), -1)}&to=${addDays(today(), 1)}`);
  prefetchApi(`/api/bookings?from=${monthStart(today())}&to=${addMonths(monthStart(today()), 1)}`);
}

export default function Login() {
  const [phase, setPhase] = useState('idle'); // idle, busy, done or error: what the building's windows are doing
  const [arriving, setArriving] = useState(true); // the windows come on one by one only once

  const [door, setDoor] = useState(null); // where the doorway is, once on the way in
  const [waiting, setWaiting] = useState(false); // through the door and the app is not there yet: its outline
  const router = useRouter();
  const page = useRef(null);
  const timers = useRef([]);

  const enter = (to) => {
    const box = page.current;
    const way = box.querySelector('.hf-door').getBoundingClientRect();
    const front = box.querySelector('.login-front').getBoundingClientRect();
    const [w, h] = [window.innerWidth, window.innerHeight];
    // A building that gave up its place (keyboard up) has no doorway: the light comes from the foot of the green.
    const x = way.width ? way.left + way.width / 2 : front.left + front.width / 2;
    const ground = way.width ? way.bottom : front.bottom;
    setDoor({
      '--door-in-x': `${x - front.left}px`, '--ground-in-y': `${ground - front.top}px`, '--ground-drop': `${h - ground}px`,
      // The sheet is half as wide again as the screen and a quarter taller, and stands on the foot of the screen.
      '--light-x': `${x - w / 2}px`, '--light-y': `${ground - h}px`,
      '--light-sx': (way.width || 26) / (w * 1.5), '--light-sy': (way.height || 30) / (h * 1.25),
    });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    fetchAhead(router, to);
    const at = still ? SWITCH_AT_STILL : SWITCH_AT;
    timers.current = [
      setTimeout(() => {
        setWaiting(to === '/' || to.startsWith('/?')); // the outline is the calendar's; other pages draw their own
        paintThemeColor('/');
        router.push(to); // if the app is ready it replaces this page before the outline shows
      }, at),
    ];
  };
  const change = (next, to) => {
    setArriving(false);
    setPhase(next);
    if (next === 'done') enter(to);
  };

  // An iPhone's keyboard covers the page without resizing it: the page takes the height left above it, so Sign In stays in view.
  useEffect(() => {
    const view = window.visualViewport;
    const fit = () => {
      if (window.innerHeight - view.height > 120) page.current?.style.setProperty('--vvh', `${view.height}px`);
      else page.current?.style.removeProperty('--vvh');
      window.scrollTo(0, 0);
      // Where even that is not enough, the button is brought up with the password box.
      if (document.activeElement?.type === 'password') page.current?.querySelector('[type=submit]').scrollIntoView({ block: 'nearest' });
    };
    // Back from the app to this page as it was left: start it fresh.
    const back = (e) => { if (e.persisted) window.location.reload(); };
    view?.addEventListener('resize', fit);
    window.addEventListener('pageshow', back);
    return () => {
      view?.removeEventListener('resize', fit);
      window.removeEventListener('pageshow', back);
      timers.current.forEach(clearTimeout);
    };
  }, []);

  return (
    <>
      <Head>
        <title>Sign in | Pulse Rooms</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <link rel="icon" href="/icon.png" type="image/png" />
      </Head>
      <main ref={page} className="login" data-enter={door ? '' : undefined} style={door ?? undefined}>
        <div className="login-front">
          <div className="login-logo">
            <Image src="/Pulse-Logo_Final.webp" alt="The Pulse Newtown" width={744} height={380} priority />
            <Image src="/Pulse-Logo_Final.webp" alt="" width={744} height={380} priority />
          </div>
          <HotelFront phase={phase} arriving={arriving} />
        </div>
        <div className={`login-panel ${phase === 'error' ? 'shake-once' : ''}`}>
          <SignInForm onPhase={change} />
        </div>
        {door && (
          <>
            <div className="login-light" aria-hidden="true" />
            <div className="login-canvas" aria-hidden="true" />
          </>
        )}
        {waiting && (
          <div className="login-outline" inert="">
            <Layout title="Calendar" wide at="/">
              <PageSkeleton />
            </Layout>
          </div>
        )}
      </main>
    </>
  );
}

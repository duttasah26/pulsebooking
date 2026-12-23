import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Image from 'next/image';
import SignInForm from '../components/ui/sign-in-form';
import HotelFront from '../components/ui/HotelFront';
import { paintThemeColor } from '../lib/theme';

// Signed in (ms; the pictures are timed in styles/login.css). The app starts loading as the view goes in through the door.
const LOAD_AT = 400;
const LOAD_AT_STILL = 150; // reduced motion: after the fade
const SETTLED_AT = 850;
const OUTLINE_AFTER = 1000; // still here this long after it settled: show that the app is coming

export default function Login() {
  const [phase, setPhase] = useState('idle'); // idle, busy, done or error: what the building's windows are doing
  const [arriving, setArriving] = useState(true); // the windows come on one by one only once

  const [door, setDoor] = useState(null); // where the doorway is, once on the way in
  const [slow, setSlow] = useState(false);
  const page = useRef(null);
  const timers = useRef([]);

  const enter = (to) => {
    const box = page.current;
    const way = box.querySelector('.hf-door').getBoundingClientRect();
    const front = box.querySelector('.login-front').getBoundingClientRect();
    const [w, h] = [window.innerWidth, window.innerHeight];
    // A building that gave up its place (keyboard up) has no doorway: the light comes from where it would be.
    const x = way.width ? way.left + way.width / 2 : front.left + front.width / 2;
    const y = way.width ? way.top + way.height / 2 : front.top + front.height / 2;
    setDoor({
      '--door-in-x': `${x - front.left}px`, '--door-in-y': `${y - front.top}px`,
      '--light-x': `${x - w / 2}px`, '--light-y': `${y - h / 2}px`,
      '--light-sx': (way.width || 26) / (w * 1.5), '--light-sy': (way.height || 30) / (h * 1.5),
    });
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timers.current = [
      setTimeout(() => window.location.assign(to), still ? LOAD_AT_STILL : LOAD_AT), // a full load, so every request starts with the new session
      setTimeout(() => paintThemeColor('/'), SETTLED_AT),
      setTimeout(() => setSlow(true), SETTLED_AT + OUTLINE_AFTER),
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
        {slow && (
          <div className="login-outline" role="status" aria-label="Opening the app">
            <i className="skeleton" />
            <i className="skeleton" />
            <i className="skeleton" />
          </div>
        )}
      </main>
    </>
  );
}

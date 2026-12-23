import { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Image from 'next/image';
import SignInForm from '../components/ui/sign-in-form';
import HotelFront from '../components/ui/HotelFront';

export default function Login() {
  const [phase, setPhase] = useState('idle'); // idle, busy, done or error: what the building's windows are doing
  const [arriving, setArriving] = useState(true); // the windows come on one by one only once

  const page = useRef(null);
  const change = (next) => {
    setArriving(false);
    setPhase(next);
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
    };
  }, []);

  return (
    <>
      <Head>
        <title>Sign in | Pulse Rooms</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <link rel="icon" href="/icon.png" type="image/png" />
      </Head>
      <main ref={page} className="login">
        <div className="login-front">
          <div className="login-logo">
            <Image src="/Pulse-Logo_Final.webp" alt="The Pulse Newtown" width={744} height={380} priority />
            <Image src="/Pulse-Logo_Final.webp" alt="" width={744} height={380} priority />
          </div>
          <HotelFront phase={phase} arriving={arriving} />
        </div>
        <div className="login-panel">
          <SignInForm onPhase={change} />
        </div>
      </main>
    </>
  );
}

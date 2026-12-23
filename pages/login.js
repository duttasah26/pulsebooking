import { useState } from 'react';
import Head from 'next/head';
import Image from 'next/image';
import SignInForm from '../components/ui/sign-in-form';
import HotelFront from '../components/ui/HotelFront';

export default function Login() {
  const [phase, setPhase] = useState('idle'); // idle, busy, done or error: what the building's windows are doing
  const [arriving, setArriving] = useState(true); // the windows come on one by one only once

  const change = (next) => {
    setArriving(false);
    setPhase(next);
  };

  return (
    <>
      <Head>
        <title>Sign in | Pulse Rooms</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <link rel="icon" href="/icon.png" type="image/png" />
      </Head>
      <main className="login">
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

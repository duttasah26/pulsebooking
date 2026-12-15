import { useEffect, useRef } from 'react';
import Head from 'next/head';
import SignInForm from '../components/ui/sign-in-form';

export default function Login() {
  // The Swell background (asciify-engine): small gold symbols that keep changing as slow waves roll through them, quiet round the
  // card, lit under the pointer. Loaded after the page so sign-in never waits for it; if it cannot load or draw (no WebGL2) the page is just plain. It
  // pauses off screen and holds a still frame with reduced motion by itself, and is torn down when the page goes.
  const page = useRef(null);
  const card = useRef(null);
  useEffect(() => {
    let bg;
    let gone = false;
    // Start once the card has finished rising: the quiet oval round it is measured when the background is made, so measuring a card
    // that is still moving left the oval in the wrong place and it jumped. The canvas then fades in (see main > canvas in globals.css).
    const risen = () => Promise.all((card.current?.getAnimations({ subtree: true }) ?? []).map((a) => a.finished.catch(() => {})));
    Promise.all([import('asciify-engine/kit'), risen()])
      .then(([{ background, swell }]) => {
        if (gone || !page.current) return;
        bg = background(page.current, {
          preset: swell,
          clear: card.current ?? false,
          palette: '#b8923a', // the logo's gold
          mark: 'glyph',
          charset: ' .:+*x=#%@', // real symbols, swapping as the waves roll
          cellSize: 8,
          speed: 1,
          opacity: 0.7,
          cursor: 'lantern',
        });
      })
      .catch(() => {});
    return () => {
      gone = true;
      bg?.destroy();
    };
  }, []);

  return (
    <>
      <Head>
        <title>Sign in | Pulse Rooms</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="icon" href="/icon.png" type="image/png" />
      </Head>
      <main ref={page} className="relative grid min-h-[100dvh] grid-cols-1 place-items-center px-4 py-10">
        <SignInForm cardRef={card} />
      </main>
    </>
  );
}

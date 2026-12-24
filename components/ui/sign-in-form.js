import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { Envelope, Eye, EyeSlash, LockSimple, WarningCircle } from '@phosphor-icons/react';
import { api } from '../../lib/useApi';
import { success } from '../../lib/haptics';
import { useRoll } from '../SaveButton';

// Only ever go back to a page inside this app.
const safeNext = (next) => (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/');

// An icon and a borderless input share one box, so the whole box is the field: its edge and icon darken when the input has the focus.
const BOX = 'group flex h-12 items-center gap-2 rounded-lg border border-field-line bg-surface pl-3 focus-within:border-ink focus-within:shadow-[0_0_0_1px_var(--ink)]';
const INPUT = 'h-full min-w-0 flex-1 rounded-lg bg-transparent pr-3 text-base text-ink outline-none placeholder:text-muted';
const LABEL = 'text-[0.9375rem] font-semibold';

// The sign-in form. `onPhase` tells the page what is happening (busy, done, error, idle) so the building can answer; with 'done' it
// also says where to go.
export default function SignInForm({ onPhase }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false); // signed in, about to open the app
  const [show, setShow] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [caps, setCaps] = useState(false); // Caps Lock is on while typing the password
  const sending = useRef(false); // set at once: a second press in the same instant sends nothing
  const nameBox = useRef(null);
  const passBox = useRef(null);
  const word = done ? 'Welcome' : busy ? 'Signing In' : 'Sign In';
  const faces = useRoll(word);

  useEffect(() => {
    api('/api/login').then((d) => setConfigured(d.configured)).catch(() => {});
    // Start in the email box only where there is a mouse: on a touch screen the keyboard would cover the page.
    if (window.matchMedia('(pointer: fine)').matches) nameBox.current?.focus();
  }, []);

  // Typing clears a message, and with it the building's dimmed windows.
  const type = (set) => (e) => {
    set(e.target.value);
    if (!error) return;
    setError('');
    onPhase('idle');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current) return;
    setError('');
    if (!name.trim() || !password) {
      // Say what is missing and put the cursor there, so the fix is one keystroke away.
      setError(!name.trim() ? 'Please type your email.' : 'Please type your password.');
      (!name.trim() ? nameBox : passBox).current?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    onPhase('busy');
    try {
      await api('/api/login', { method: 'POST', body: { name, password, remember } });
      setDone(true);
      success();
      onPhase('done', safeNext(router.query.next)); // the page lets you in, then opens the app
    } catch (err) {
      setError(err.message);
      sending.current = false;
      setBusy(false);
      onPhase('error');
      passBox.current?.select(); // a wrong password is the usual reason: select it so typing replaces it
    }
  };

  // A finger on Sign In closes the keyboard, the page grows and the button moves away from under it, so the browser makes no click of the
  // tap. The touch itself still ends on the button: that is what signs in. A finger that slid away was a scroll, not a tap.
  const touch = useRef(null);
  const touchStart = (e) => { touch.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; };
  const touchEnd = (e) => {
    const from = touch.current;
    touch.current = null;
    const { clientX, clientY } = e.changedTouches[0];
    if (!from || Math.hypot(clientX - from[0], clientY - from[1]) > 12) return;
    submit(e); // it prevents the click that would follow
  };

  return (
    <form onSubmit={submit} className="flex w-full max-w-[25rem] flex-col gap-3" noValidate>
      <h1 className="sr-only">Sign in</h1>

      {!configured && (
        <p role="alert" className="rounded-lg bg-surface-2 px-4 py-3 text-base">
          Login is not set up yet. Add STAFF_ACCOUNTS and SESSION_SECRET to the environment variables (see .env.example).
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="login-name" className={LABEL}>Email</label>
        <div className={BOX}>
          <Envelope size={20} aria-hidden="true" className="shrink-0 text-muted group-focus-within:text-ink" />
          <input id="login-name" ref={nameBox} name="username" type="email" inputMode="email" placeholder="Enter your email" className={INPUT} aria-invalid={error && !name.trim() ? true : undefined} aria-describedby={error ? 'login-error' : undefined} readOnly={busy} value={name} onChange={type(setName)} autoComplete="username" autoCapitalize="none" spellCheck={false} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="login-password" className={LABEL}>Password</label>
        <div className={BOX}>
          <LockSimple size={20} aria-hidden="true" className="shrink-0 text-muted group-focus-within:text-ink" />
          <input id="login-password" ref={passBox} name="password" type={show ? 'text' : 'password'} placeholder="Enter your password" className={INPUT} aria-invalid={error && name.trim() && !password ? true : undefined} aria-describedby={error ? 'login-error' : undefined} readOnly={busy} onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock') ?? false)} onBlur={() => setCaps(false)} value={password} onChange={type(setPassword)} autoComplete="current-password" />
          <button type="button" className="btn btn-quiet btn-icon h-full shrink-0" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeSlash size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
        {caps && !error && (
          <p role="status" className="flex items-center gap-2 text-base text-muted"><WarningCircle size={20} aria-hidden="true" className="shrink-0" />Caps Lock is on</p>
        )}
      </div>

      <label className="flex min-h-11 items-center gap-2 text-base">
        <input type="checkbox" className="size-6 accent-[var(--ink)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember me
      </label>

      {error && <p id="login-error" key={error} role="alert" className="animate-fade rounded-lg bg-danger-soft px-4 py-3 text-base font-medium text-danger">{error}</p>}

      <button type="submit" className="btn btn-block btn-gold" disabled={busy} onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchCancel={() => { touch.current = null; }}>
        <span className="grid place-items-center">
          {faces.map(([key, text, motion]) => (
            <span key={key} aria-hidden="true" className={`[grid-area:1/1] ${motion}`}>{text}</span>
          ))}
          <span className="sr-only">{word}</span>
        </span>
      </button>
      <span role="status" className="sr-only">{busy ? word : ''}</span>
    </form>
  );
}

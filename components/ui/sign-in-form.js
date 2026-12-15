import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/router';
import { Envelope, Eye, EyeSlash, LockSimple, WarningCircle } from '@phosphor-icons/react';
import { api } from '../../lib/useApi';

// Only ever go back to a page inside this app.
const safeNext = (next) => (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/');

// An icon and a borderless input share one box, so the whole box is the field: its edge darkens when the input has the focus.
const BOX = 'flex h-12 items-center gap-2 rounded-lg border border-field-line bg-surface pl-3 focus-within:border-ink focus-within:shadow-[0_0_0_1px_var(--ink)]';
const INPUT = 'h-full min-w-0 flex-1 rounded-lg bg-transparent pr-3 text-base text-ink outline-none placeholder:text-muted';
const LABEL = 'text-[0.9375rem] font-semibold';

// The sign-in card. `cardRef` lets the page keep its background quiet around it.
export default function SignInForm({ cardRef }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [caps, setCaps] = useState(false); // Caps Lock is on while typing the password
  const nameBox = useRef(null);
  const passBox = useRef(null);

  useEffect(() => {
    api('/api/login').then((d) => setConfigured(d.configured)).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !password) {
      // Say what is missing and put the cursor there, so the fix is one keystroke away.
      setError(!name.trim() ? 'Please type your email.' : 'Please type your password.');
      (!name.trim() ? nameBox : passBox).current?.focus();
      return;
    }
    setBusy(true);
    try {
      await api('/api/login', { method: 'POST', body: { name, password, remember } });
      window.location.assign(safeNext(router.query.next)); // a full load, so every request starts with the new session
    } catch (err) {
      setError(err.message);
      setBusy(false);
      passBox.current?.select(); // a wrong password is the usual reason: select it so typing replaces it
    }
  };

  return (
    <div ref={cardRef} className="login-rise relative w-full max-w-md rounded-2xl border border-line bg-surface shadow-md">
      <form onSubmit={submit} className="flex flex-col gap-6 p-6" noValidate>
        <h1 className="sr-only">Sign in</h1>
        <Image src="/Pulse-Logo_Final.webp" alt="The Pulse Newtown" width={744} height={380} priority className="mx-auto h-16 w-auto" />

        {!configured && (
          <p role="alert" className="rounded-lg bg-surface-2 px-4 py-3 text-base">
            Login is not set up yet. Add STAFF_ACCOUNTS and SESSION_SECRET to the environment variables (see .env.example).
          </p>
        )}

        <div className="flex flex-col gap-2">
          <label htmlFor="login-name" className={LABEL}>Email</label>
          <div className={BOX}>
            <Envelope size={20} aria-hidden="true" className="shrink-0 text-muted" />
            <input id="login-name" ref={nameBox} name="username" type="email" inputMode="email" placeholder="Enter your email" className={INPUT} aria-invalid={error && !name.trim() ? true : undefined} aria-describedby={error ? 'login-error' : undefined} readOnly={busy} value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="login-password" className={LABEL}>Password</label>
          <div className={BOX}>
            <LockSimple size={20} aria-hidden="true" className="shrink-0 text-muted" />
            <input id="login-password" ref={passBox} name="password" type={show ? 'text' : 'password'} placeholder="Enter your password" className={INPUT} aria-invalid={error && name.trim() && !password ? true : undefined} aria-describedby={error ? 'login-error' : undefined} readOnly={busy} onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock') ?? false)} onBlur={() => setCaps(false)} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            <button type="button" className="btn btn-quiet btn-icon h-full shrink-0" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeSlash size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
            </button>
          </div>
          {caps && !error && (
            <p role="status" className="flex items-center gap-2 text-base text-muted"><WarningCircle size={20} aria-hidden="true" className="shrink-0" />Caps Lock is on</p>
          )}
        </div>

        <label className="-my-2 flex min-h-11 items-center gap-2 self-start text-[0.9375rem]">
          <input type="checkbox" className="size-4 accent-[var(--ink)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Remember me
        </label>

        {error && <p id="login-error" key={error} role="alert" className="animate-shake rounded-lg bg-danger-soft px-4 py-3 text-base font-medium text-danger">{error}</p>}

        <button type="submit" className="btn btn-block bg-[#c9a44c] font-semibold text-[#231a05] hover:bg-[#bd9740] disabled:opacity-100" disabled={busy}>
          {busy ? (
            <span className="inline-flex items-center gap-2" role="status">
              Signing in
              <span aria-hidden="true" className="spinner size-4 rounded-full border-2 border-current border-t-transparent" />
            </span>
          ) : 'Sign In'}
        </button>
      </form>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { Logo } from './Brand.jsx';
import { api } from '../api.js';
import { isStill } from '../lib/prefs.js';

const shake = (el) => { if (!isStill()) el?.animate([0, -9, 9, -5, 5, 0].map((v) => ({ transform: `translateX(${v}px)` })), 420); };
const NAME = 'radiant.name';

// Owner: just the password. Guests: their name and password (the guest address always asks for both).
export default function Login({ onIn, guestDoor = false }) {
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME) || ''; } catch { return ''; } });
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [asName, setAsName] = useState(guestDoor || !!name), card = useRef(null);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api('/login', { method: 'POST', body: { name: asName ? name.trim() : '', password: pw } });
      try { if (asName && name.trim()) localStorage.setItem(NAME, name.trim()); else localStorage.removeItem(NAME); } catch { /* storage off */ }
      onIn();
    } catch (x) { setErr(x.message); setBusy(false); shake(card.current); }
  };
  return (
    <div className="login">
      <form className="glass login-card" onSubmit={submit} ref={card}>
        <Logo size={104} />
        <h1>{guestDoor ? 'Welcome' : 'Welcome back'}</h1>
        {guestDoor && <p className="soft login-sub">Sign in with the name and password you chose from your invite.</p>}
        {asName && <><label htmlFor="nm">Name</label><input id="nm" className="login-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoFocus={!name} /></>}
        <label htmlFor="pw">Password</label>
        <div className="pw">
          <input id="pw" type="password" autoFocus={!asName || !!name} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" aria-invalid={!!err} aria-describedby="pw-err" />
          <button className="btn lit round" disabled={busy || !pw || (asName && !name.trim())} aria-label="Sign in"><ArrowRight size={20} weight="bold" /></button>
        </div>
        <div className="err-line" id="pw-err" role="alert">{err}</div>
        {!guestDoor && <button type="button" className="link-btn" onClick={() => { setAsName(!asName); setErr(''); }}>{asName ? 'This is my Radiant' : 'I was invited'}</button>}
      </form>
    </div>
  );
}

// Opening an invite: choose a name and password, then you're in
export function Join({ code, onIn }) {
  const [info, setInfo] = useState(null), [gone, setGone] = useState(null), [name, setName] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), card = useRef(null);
  useEffect(() => { api(`/join/${encodeURIComponent(code)}`).then(setInfo).catch((e) => setGone(e.message)); }, [code]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/join', { method: 'POST', body: { code, name: name.trim(), password: pw } }); try { localStorage.setItem(NAME, name.trim()); } catch { /* storage off */ } location.hash = '#/library'; onIn(); }
    catch (x) { setErr(x.message); setBusy(false); shake(card.current); }
  };
  const until = info?.expires ? new Date(info.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  return (
    <div className="login">
      <form className="glass login-card join" onSubmit={submit} ref={card}>
        <Logo size={96} />
        {gone ? <><h1>This invite can&rsquo;t be used</h1><p className="soft login-sub">{gone} Ask for a new link.</p></> : (
          <>
            <h1>You&rsquo;re invited</h1>
            <p className="soft login-sub">{info ? <>Watch {info.names.join(', ').replace(/, ([^,]*)$/, ' and $1').toLowerCase()}{until ? <>, until {until}</> : ''}. Pick a name and a password to sign in with.</> : 'Checking your invite'}</p>
            <label htmlFor="jn">Your name</label>
            <input id="jn" className="login-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoFocus maxLength={32} />
            <label htmlFor="jp">Password</label>
            <div className="pw">
              <input id="jp" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={8} aria-invalid={!!err} aria-describedby="jp-err jp-hint" />
              <button className="btn lit round" disabled={busy || !info || name.trim().length < 2 || pw.length < 8} aria-label="Join"><ArrowRight size={20} weight="bold" /></button>
            </div>
            <small id="jp-hint" className="soft">At least 8 characters.</small>
            <div className="err-line" id="jp-err" role="alert">{err}</div>
          </>
        )}
      </form>
    </div>
  );
}

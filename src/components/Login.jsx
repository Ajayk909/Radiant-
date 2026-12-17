import { useRef, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { Logo } from './Brand.jsx';
import { api } from '../api.js';
import { isStill } from '../lib/prefs.js';
export default function Login({ onIn }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), card = useRef(null);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/login', { method: 'POST', body: { password: pw } }); onIn(); }
    catch (x) { setErr(x.message); setBusy(false); if (!isStill()) card.current?.animate([0, -9, 9, -5, 5, 0].map((v) => ({ transform: `translateX(${v}px)` })), 420); }
  };
  return (
    <div className="login">
      <form className="glass login-card" onSubmit={submit} ref={card}>
        <Logo size={104} />
        <h1>Welcome back</h1>
        <label htmlFor="pw">Password</label>
        <div className="pw">
          <input id="pw" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" aria-invalid={!!err} aria-describedby="pw-err" />
          <button className="btn lit round" disabled={busy || !pw} aria-label="Sign in"><ArrowRight size={20} weight="bold" /></button>
        </div>
        <div className="err-line" id="pw-err" role="alert">{err}</div>
      </form>
    </div>
  );
}

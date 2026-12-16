import { useState } from 'react';
import { motion, useAnimationControls } from 'framer-motion';
import { ArrowRight } from '@phosphor-icons/react';
import { Avatar } from './Brand.jsx';
import { api } from '../api.js';
export default function Login({ onIn }) {
  const [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const shake = useAnimationControls();
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/login', { method: 'POST', body: { password: pw } }); onIn(); }
    catch (x) { setErr(x.message); shake.start({ x: [0, -9, 9, -5, 5, 0], transition: { duration: 0.42 } }); setBusy(false); }
  };
  return (
    <div className="login">
      <motion.form className="glass login-card" onSubmit={submit} animate={shake}>
        <Avatar size={92} />
        <h1>Welcome back</h1>
        <label htmlFor="pw">Password</label>
        <div className="field">
          <input id="pw" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" aria-invalid={!!err} aria-describedby="pw-err" />
          <button className="btn lit round" disabled={busy || !pw} aria-label="Sign in"><ArrowRight size={20} weight="bold" /></button>
        </div>
        <div className="err" id="pw-err" role="alert">{err}</div>
      </motion.form>
    </div>
  );
}

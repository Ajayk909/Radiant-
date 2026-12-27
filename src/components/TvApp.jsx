import { useEffect, useState } from 'react';
import { Television, Check, DownloadSimple, CaretDown } from '@phosphor-icons/react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';

// The Radiant TV app (Roku): sign a TV in with the code it shows, and get the app for side-loading.
// Used as its own page (#/tv, guests too) and inside Settings → TV app.
export function SignInTv({ code: first = '' }) {
  const { say } = useApp();
  const [code, setCode] = useState(first.toUpperCase()), [busy, setBusy] = useState(false), [done, setDone] = useState(null);
  const tidy = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const go = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try { const r = await api('/tv/approve', { method: 'POST', body: { code } }); setDone(r.name || 'you'); setCode(''); }
    catch (err) { say?.('err', err.message); }
    setBusy(false);
  };
  return (
    <div className="tv-signin">
      <h2><Television size={24} weight="duotone" />Sign in a TV</h2>
      <p className="soft">Open Radiant on the TV. It shows a 6-letter code: type it here.</p>
      <form className="tv-code" onSubmit={go}>
        <input value={code} onChange={(e) => { setCode(tidy(e.target.value)); setDone(null); }} placeholder="ABC123" inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label="Code on the TV" maxLength={6} />
        <button className="btn lit" disabled={busy || code.length !== 6}>{busy ? 'Signing in…' : 'Sign in TV'}</button>
      </form>
      {done && <p className="tv-done"><Check size={18} weight="bold" />The TV is signed in as <b>{done}</b>. It opens by itself in a few seconds.</p>}
    </div>
  );
}

export function GetTvApp() {
  const { say } = useApp();
  const [info, setInfo] = useState(null), [server, setServer] = useState(''), [open, setOpen] = useState(false);
  const load = (s) => api(`/tv/app${s ? `?server=${encodeURIComponent(s)}` : ''}`).then((d) => { setInfo(d); if (!s) setServer(d.server || ''); }).catch((e) => say?.('err', e.message));
  useEffect(() => { if (open && !info) load(); }, [open]);
  const download = async () => {
    const d = info?.guest || server === info?.server ? info : await api(`/tv/app?server=${encodeURIComponent(server)}`);
    if (!d?.url) return say?.('err', 'Type the address the TV should use first.');
    location.href = d.url;
  };
  return (
    <div className="tv-get">
      <button className="tv-get-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><b>Get the app on a Roku TV</b><small className="soft">Once per TV. Takes about 5 minutes.</small></span><CaretDown size={18} weight="bold" />
      </button>
      {open && (
        <ol className="steps tv-steps">
          <li>
            <b>Turn on developer mode on the TV.</b> With the Roku remote press <b>Home ×3, Up ×2, Right, Left, Right, Left, Right</b>.
            Accept, set a password you&rsquo;ll remember, and let the TV restart. Note the address it shows, like <code>http://192.168.1.50</code>.
          </li>
          <li>
            <b>Download the app.</b>
            {info && !info.guest && (
              <label className="tv-server">
                <span className="soft">Address the TV uses to reach Radiant {info.lan ? '(your PC on the home Wi-Fi)' : ''}</span>
                <input value={server} onChange={(e) => setServer(e.target.value.trim())} placeholder="http://192.168.1.20:3000" spellCheck={false} />
              </label>
            )}
            {info?.guest && <small className="soft">It connects to {info.server}.</small>}
            <button className="btn tile small" onClick={download} disabled={!info}><DownloadSimple size={16} />Download Radiant-TV.zip</button>
          </li>
          <li>
            <b>Install it.</b> On a computer on the <b>same Wi-Fi as the TV</b>, open the TV&rsquo;s address, sign in as <code>rokudev</code> with
            your password, choose <b>Upload</b>, pick <code>Radiant-TV.zip</code> and press <b>Install with zip</b>.
          </li>
          <li><b>Sign in.</b> Radiant opens on the TV with a code. Type it above.</li>
        </ol>
      )}
    </div>
  );
}

export default function TvApp({ code }) {
  return (
    <div className="page tv-page">
      <header className="page-head"><h1>TV</h1></header>
      <section className="panel glass"><SignInTv code={code} /><GetTvApp /></section>
    </div>
  );
}

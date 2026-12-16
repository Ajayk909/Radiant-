import { useEffect, useState } from 'react';
import { ArrowsClockwise, Play, SignOut } from '@phosphor-icons/react';
import { api } from '../api.js';
import { setPref, usePrefs } from '../lib/prefs.js';
import { useApp } from '../App.jsx';
import { Mark } from './Brand.jsx';

const Switch = ({ on, set, label, hint }) => (
  <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} onClick={() => set(!on)}><span><b>{label}</b><small>{hint}</small></span><i /></button>
);
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

export default function Settings() {
  const { update: u, setUpdate, startUpdate, replay, signOut, say } = useApp(), p = usePrefs(), [busy, setBusy] = useState(false);
  const check = async () => { setBusy(true); try { setUpdate(await api('/update?check=1')); } catch (e) { say('err', e.message); } setBusy(false); };
  const auto = async (on) => { try { setUpdate(await api('/update/auto', { method: 'POST', body: { on } })); } catch (e) { say('err', e.message); } };
  useEffect(() => { if (!u) check(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = u?.available;
  return (
    <div className="page page-pad settings">
      <h1>Settings</h1>
      <section className={`upd glass ${ready ? 'ready' : ''}`}>
        <Mark size={190} lit={ready ? 1 : 0.45} className="upd-mark" />
        <div className="upd-copy">
          <h2>{ready ? `Radiant ${u.latest} is ready` : u?.error ? 'Something went wrong' : 'Radiant is up to date'}</h2>
          <p>{u?.error && !ready ? u.error : `You have version ${u?.version || '...'}${u?.checkedAt ? `, checked ${ago(u.checkedAt)}` : ''}.`}</p>
          {ready && u.notes?.length > 0 && <ul>{u.notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}</ul>}
          <div className="actions">{ready ? <button className="btn lit" onClick={startUpdate}>Update now</button>
            : <button className="btn glass" onClick={check} disabled={busy}><ArrowsClockwise size={18} className={busy ? 'turn' : ''} />{busy ? 'Checking' : 'Check for updates'}</button>}</div>
          <Switch on={!!u?.auto} set={auto} label="Update automatically" hint="Checks every six hours and installs new versions by itself." />
        </div>
      </section>
      <div className="set-cols">
        <section>
          <h2>Opening</h2>
          <div className="seg">{[['full', 'Full'], ['short', 'Short'], ['off', 'Off']].map(([k, l]) => <button key={k} className={p.opening === k ? 'on' : ''} aria-pressed={p.opening === k} onClick={() => setPref('opening', k)}>{l}</button>)}</div>
          <Switch on={p.sound} set={(v) => setPref('sound', v)} label="Opening sound" hint="Your browser may hold it back until you click something." />
          <button className="btn glass" onClick={replay}><Play size={16} weight="fill" />Play the opening</button>
        </section>
        <section><h2>Motion</h2><Switch on={p.calm} set={(v) => setPref('calm', v)} label="Calm mode" hint="Turns off animation and moving light." /></section>
        <section><h2>Account</h2><button className="btn glass" onClick={signOut}><SignOut size={18} />Sign out</button></section>
      </div>
    </div>
  );
}

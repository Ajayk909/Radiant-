import { useEffect, useRef, useState } from 'react';
import { X } from '@phosphor-icons/react';
import { api } from '../api.js';
import { useApp } from '../App.jsx';
import Lottie from './Lottie.jsx';
import { Logo } from './Brand.jsx';

const KEY = 'radiant.later';
export function UpdateNotice() {
  const { update, startUpdate } = useApp();
  const [gone, setGone] = useState(() => { try { return sessionStorage.getItem(KEY); } catch { return null; } });
  if (!update?.available || gone === update.latest || location.hash.startsWith('#/settings')) return null;
  const later = () => { setGone(update.latest); try { sessionStorage.setItem(KEY, update.latest); } catch { /* storage off */ } };
  return (
    <div className="notice glass">
      <Logo size={34} /><span>Radiant {update.latest} is ready</span>
      <button className="btn lit small" onClick={startUpdate}>Update</button>
      <button className="btn quiet round small" onClick={later} aria-label="Later"><X size={16} /></button>
    </div>
  );
}

const STEP = { checking: ['Finding the new version', 0.1], downloading: ['Downloading', 0.35], unpacking: ['Unpacking', 0.55], testing: ['Testing it before switching', 0.75], restarting: ['Switching over', 1] };
export function Updating({ from, onClose }) {
  const [s, setS] = useState({ phase: 'checking' }), [err, setErr] = useState(null), box = useRef(null);
  useEffect(() => {
    let live = true, t, misses = 0; box.current?.focus();
    const poll = async () => {
      try {
        const u = await api('/update/status'); if (!live) return;
        misses = 0;
        if (u.version !== from) { setS({ phase: 'restarting' }); setTimeout(() => location.reload(), 900); return; }
        if (u.phase === 'failed' || u.phase === 'idle') { setErr(u.error || 'You already have the newest version.'); return; }
        setS(u);
      } catch {
        misses += 1; if (!live) return;
        if (misses > 60) { setErr('Radiant has not come back yet. Check the radiant container in Docker Desktop.'); return; }
        setS({ phase: 'restarting' });
      }
      t = setTimeout(poll, 800);
    };
    api('/update', { method: 'POST' }).then(() => live && poll()).catch((e) => live && setErr(e.message));
    return () => { live = false; clearTimeout(t); };
  }, [from]);
  const [label, v] = STEP[s.phase] || STEP.checking;
  return (
    <div className="updating" role="alertdialog" aria-modal="true" aria-label="Updating Radiant" tabIndex={-1} ref={box}>
      {err ? <><Logo size={120} /><h2>Update not installed</h2><p>{err}</p><button className="btn tile" onClick={onClose}>Close</button></>
        : <><Lottie name="loader" size={220} /><h2>{label}</h2><p>Radiant reopens by itself. Downloads carry on in the background.</p><div className="updating-bar"><i style={{ transform: `scaleX(${v})` }} /></div></>}
    </div>
  );
}

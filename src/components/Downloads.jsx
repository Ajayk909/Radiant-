import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Pause, Play, HardDrives } from '@phosphor-icons/react';
import { api, fmtBytes, fmtEta, matchTitle, parseRelease, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import { Mark } from './Brand.jsx';
import Beam from './Beam.jsx';

export const stateOf = (t) => {
  const s = t.state;
  return /error|missing/i.test(s) ? 'Stopped by an error' : t.progress >= 1 ? 'Complete' : /stopped|paused/i.test(s) ? 'Paused' : /stalled/i.test(s) ? 'Waiting for people to share'
    : /meta/i.test(s) ? 'Fetching details' : /queued/i.test(s) ? 'Queued' : /check/i.test(s) ? 'Checking files' : /moving/i.test(s) ? 'Moving files' : 'Downloading';
};
const KIND = { radarr: 'Movie', sonarr: 'Show', 'tv-sonarr': 'Show', music: 'Music', audiobooks: 'Audiobook', books: 'Book' };

function Row({ t, act }) {
  const bad = t.st.startsWith('Stopped'), done = t.progress >= 1, paused = t.st === 'Paused' || bad;
  const art = t.match?.poster && tmdb(t.match.poster, 'w185');
  return (
    <motion.article layout="position" className={`dl ${done ? 'done' : ''} ${paused && !done ? 'paused' : ''}`} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
      <div className="dl-art">{art ? <><img src={art} alt="" /><img className="rising" src={art} alt="" style={{ clipPath: `inset(${(1 - t.progress) * 100}% 0 0 0)` }} /></> : <Mark size={44} lit={t.progress} />}</div>
      <div className="dl-main">
        <h3>{t.match?.title || t.info.name}</h3>
        <p className="dl-raw" title={t.name}>{[KIND[t.category], ...t.info.tags.slice(0, 4)].filter(Boolean).join(', ')}</p>
        <Beam value={t.progress} live={t.st === 'Downloading'} tone={bad ? 'bad' : done ? 'done' : paused ? 'off' : ''} />
        <p className={`dl-sub ${bad ? 'warn' : ''}`}>
          <span>{t.st}</span><span>{done ? fmtBytes(t.size) : `${(t.progress * 100).toFixed(1)}% of ${fmtBytes(t.size)}`}</span>
          {t.dlspeed > 0 && <span>{fmtBytes(t.dlspeed)}/s</span>}{t.st === 'Downloading' && <span>{fmtEta(t.eta)} left</span>}
        </p>
      </div>
      {!done && <button className="btn glass round" onClick={() => act(t.hash, paused ? 'resume' : 'pause')} aria-label={`${paused ? 'Resume' : 'Pause'} ${t.info.name}`}>{paused ? <Play size={18} weight="fill" /> : <Pause size={18} weight="fill" />}</button>}
    </motion.article>
  );
}

export default function Downloads() {
  const { say, setArt } = useApp();
  const [items, setItems] = useState(null), [err, setErr] = useState(null), [disk, setDisk] = useState(null), [lib, setLib] = useState([]);
  const peak = useRef(2e6), again = useRef(() => {});
  useEffect(() => {
    let live = true;
    const load = () => api('/downloads').then((x) => { if (live) { setItems(x); setErr(null); } }).catch((e) => live && setErr(e.message));
    const space = () => api('/disk').then((x) => live && setDisk(x)).catch(() => {});
    again.current = load; load(); space();
    Promise.allSettled([api('/library/movies'), api('/library/tv')]).then((r) => live && setLib(r.flatMap((x) => x.value || [])));
    const a = setInterval(load, 3000), b = setInterval(space, 20000);
    return () => { live = false; clearInterval(a); clearInterval(b); };
  }, []);
  const rows = useMemo(() => (items || []).map((t) => ({ ...t, st: stateOf(t), info: parseRelease(t.name), match: matchTitle(t.name, lib) }))
    .sort((a, b) => (a.progress >= 1) - (b.progress >= 1) || b.dlspeed - a.dlspeed), [items, lib]);
  const first = rows.find((r) => r.match?.poster)?.match.poster;
  useEffect(() => { setArt(first || null); }, [first, setArt]);
  const act = async (h, a) => { try { await api(`/downloads/${h}/${a}`, { method: 'POST' }); setTimeout(() => again.current(), 500); } catch (e) { say('err', e.message); } };
  const speed = rows.reduce((a, x) => a + x.dlspeed, 0); peak.current = Math.max(peak.current, speed);
  const [num, unit] = fmtBytes(speed).split(' '), short = disk?.free != null && disk.pending > disk.free;
  return (
    <div className="page page-pad">
      <header className="dl-head">
        <h1>Downloads</h1>
        <div className="gauge"><Mark size={300} lit={speed ? Math.max(0.15, speed / peak.current) : 0} /><div className="gauge-n"><b>{num}</b><span>{unit}/s</span></div></div>
        {disk?.free != null && (
          <div className={`space ${short ? 'short' : ''}`}><HardDrives size={26} />
            <p>{short ? <><b>Not enough room.</b> {fmtBytes(disk.pending)} still to download, {fmtBytes(disk.free)} free.</> : <><b>{fmtBytes(disk.free)} free.</b> {disk.pending ? `${fmtBytes(disk.pending)} still to download.` : 'Nothing left to download.'}</>}</p>
          </div>
        )}
      </header>
      {err && <div className="note">{err}</div>}
      {items && !items.length && <div className="empty"><h3>All quiet</h3><p>Choose something from a stream and watch it arrive here.</p><a className="btn lit" href="#/s/movies">Find a movie</a></div>}
      <div className="dls"><AnimatePresence initial={false}>{rows.map((t) => <Row key={t.hash} t={t} act={act} />)}</AnimatePresence></div>
    </div>
  );
}

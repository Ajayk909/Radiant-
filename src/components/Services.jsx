import { useEffect, useState } from 'react';
import { Binoculars, ShieldCheck, HandWaving } from '@phosphor-icons/react';
import { siPlex, siJellyfin, siRadarr, siSonarr, siQbittorrent } from 'simple-icons';
import { api } from '../api.js';

// The stack drawn the way a title travels through it. Light runs along a link only while both ends are up.
const AT = { seerr: [9, 50], radarr: [30, 22], sonarr: [30, 78], prowlarr: [50, 50], flaresolverr: [50, 86], qbittorrent: [70, 50], plex: [91, 22], jellyfin: [91, 78] };
const LINKS = [['seerr', 'radarr'], ['seerr', 'sonarr'], ['radarr', 'prowlarr'], ['sonarr', 'prowlarr'], ['prowlarr', 'qbittorrent'], ['qbittorrent', 'plex'], ['qbittorrent', 'jellyfin'], ['flaresolverr', 'prowlarr']];
const JOB = { seerr: 'Takes requests', radarr: 'Manages movies', sonarr: 'Manages shows', prowlarr: 'Searches indexers', flaresolverr: 'Gets past site checks', qbittorrent: 'Downloads', plex: 'Plays it', jellyfin: 'Plays it' };
const LOGO = { plex: siPlex, jellyfin: siJellyfin, radarr: siRadarr, sonarr: siSonarr, qbittorrent: siQbittorrent };
const GLYPH = { seerr: HandWaving, prowlarr: Binoculars, flaresolverr: ShieldCheck };
function Logo({ id }) {
  const G = GLYPH[id];
  return LOGO[id] ? <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={LOGO[id].path} /></svg> : <G size={28} weight="fill" />;
}
const curve = ([x1, y1], [x2, y2]) => { const a = x1 * 10, b = y1 * 5, c = x2 * 10, d = y2 * 5, m = (a + c) / 2; return a === c ? `M${a} ${b}L${c} ${d}` : `M${a} ${b}C${m} ${b} ${m} ${d} ${c} ${d}`; };

export default function Services() {
  const [list, setList] = useState(null), [err, setErr] = useState(null);
  useEffect(() => {
    let live = true;
    const load = () => api('/services').then((x) => { if (live) { setList(x); setErr(null); } }).catch((e) => live && setErr(e.message));
    load(); const t = setInterval(load, 10000);
    return () => { live = false; clearInterval(t); };
  }, []);
  const up = Object.fromEntries((list || []).map((s) => [s.id, s.up])), down = (list || []).filter((s) => !s.up);
  const nodes = list || Object.keys(AT).map((id) => ({ id, name: '' }));
  return (
    <div className="page page-pad">
      <header className="svc-head">
        <h1>Services</h1>
        <p role="status">{!list ? 'Checking every app' : down.length ? `${down.map((s) => s.name).join(' and ')} ${down.length > 1 ? 'are' : 'is'} not answering.` : 'Everything is running.'}</p>
      </header>
      {err && <div className="note">{err}</div>}
      <div className="map">
        <svg viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
          {LINKS.map(([a, b], i) => {
            const p = curve(AT[a], AT[b]);
            return <g key={a + b}><path d={p} className="wire" />{up[a] && up[b] && <path d={p} className="pulse" pathLength="100" style={{ animationDelay: `${-i * 0.55}s` }} />}</g>;
          })}
        </svg>
        {nodes.filter((s) => AT[s.id]).map((s, i) => (
          <a key={s.id} className={`node ${list ? (s.up ? 'up' : 'down') : 'wait'}`} style={{ left: `${AT[s.id][0]}%`, top: `${AT[s.id][1]}%`, '--i': i }} href={s.port ? `${location.protocol}//${location.hostname}:${s.port}${s.path}` : undefined} target="_blank" rel="noreferrer">
            <span className="node-face"><Logo id={s.id} /></span>
            <span className="node-t"><b>{s.name}</b><small>{list ? (s.up ? JOB[s.id] : 'Not answering') : ''}</small></span>
          </a>
        ))}
      </div>
    </div>
  );
}

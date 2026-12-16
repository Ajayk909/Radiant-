import { useEffect, useRef, useState } from 'react';
import { X, Star, Play, Check, Sparkle, ListMagnifyingGlass } from '@phosphor-icons/react';
import { api, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import Releases from './Releases.jsx';
import Lottie from './Lottie.jsx';

export default function Detail({ item }) {
  const { close, say } = useApp();
  const [d, setD] = useState(item), [rel, setRel] = useState(false), [req, setReq] = useState(null);
  const box = useRef(null), relRef = useRef(null), back = useRef(document.activeElement);
  useEffect(() => {
    let live = true; box.current.focus();
    api(`/details/${item.type}/${item.id}`).then((x) => live && setD((o) => ({ ...x, poster: o.poster || x.poster }))).catch(() => {});
    const k = (e) => {
      if (e.key === 'Escape') close();
      if (e.key !== 'Tab') return;
      const f = [...box.current.querySelectorAll('a[href],button:not([disabled]),input')], a = document.activeElement;
      if (!f.length) return;
      if (e.shiftKey && (a === f[0] || a === box.current)) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    };
    addEventListener('keydown', k);
    const b = back.current;
    return () => { live = false; removeEventListener('keydown', k); setTimeout(() => b?.isConnected && b.focus({ preventScroll: true }), 0); };
  }, [item, close]);
  useEffect(() => { if (rel) relRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [rel]);
  const request = async () => {
    setReq('busy');
    try { await api('/request', { method: 'POST', body: { type: item.type, id: item.id } }); setReq('done'); say('ok', `${item.type === 'tv' ? 'Sonarr' : 'Radarr'} will fetch ${d.title}.`); }
    catch (e) { setReq(null); say('err', e.message); }
  };
  const asked = req === 'done' || [2, 3].includes(d.status);
  const facts = [d.year, d.runtime ? `${Math.floor(d.runtime / 60) ? `${Math.floor(d.runtime / 60)}h ` : ''}${d.runtime % 60}m` : null,
    d.seasons ? `${d.seasons} season${d.seasons > 1 ? 's' : ''}` : null, d.genres?.slice(0, 3).join(', ')].filter(Boolean);
  return (
    <div className="detail" role="dialog" aria-modal="true" aria-label={d.title} tabIndex={-1} ref={box}>
      <div className="detail-art" style={{ backgroundImage: `url("${d.backdrop || d.poster}")` }} />
      <button className="btn glass round detail-x" onClick={close} aria-label="Close"><X size={20} weight="bold" /></button>
      <div className="detail-main page-pad">
        <div className="detail-poster"><img src={tmdb(d.poster, 'w342')} alt="" /></div>
        <div className="detail-copy">
          <h1>{d.title}</h1>
          <p className="facts">{facts.map((f) => <span key={f}>{f}</span>)}{d.rating ? <span><Star size={14} weight="fill" /> {d.rating.toFixed(1)}</span> : null}</p>
          {d.tagline && <p className="tagline">{d.tagline}</p>}
          <p className="overview">{d.overview}</p>
          <div className="actions">
            {d.status === 5 ? <a className="btn lit" href={`${location.protocol}//${location.hostname}:32400/web`} target="_blank" rel="noreferrer"><Play size={18} weight="fill" />Watch in Plex</a>
              : asked ? <span className="btn done">{req === 'done' ? <Lottie name="success" size={30} loop={false} /> : <Check size={18} weight="bold" />}Requested</span>
              : <button className="btn lit" onClick={request} disabled={req === 'busy'}><Sparkle size={18} weight="fill" />{req === 'busy' ? 'Requesting' : 'Get it for me'}</button>}
            {!rel && <button className="btn glass" onClick={() => setRel(true)}><ListMagnifyingGlass size={18} />Browse releases</button>}
          </div>
        </div>
      </div>
      {rel && <div className="detail-rel page-pad" ref={relRef}><h2>Releases</h2><Releases query={item.type === 'movie' && d.year ? `${d.title} ${d.year}` : d.title} stream={item.type === 'tv' ? 'tv' : 'movies'} /></div>}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from '@phosphor-icons/react';
import { STREAMS } from '../data.js';
import { api, fmtBytes, fmtEta, parseRelease, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import { STREAM_ICON } from './Dock.jsx';
import LightField from './LightField.jsx';
import Poster from './Poster.jsx';
import Beam from './Beam.jsx';
import { stateOf } from './Downloads.jsx';

const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

// Five slits of light. The one you reach for opens.
function Slit({ s, open, onOpen, art }) {
  const Icon = STREAM_ICON[s.id];
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!open || art.length < 2) return undefined;
    const t = setInterval(() => setN((x) => (x + 1) % art.length), 6500);
    return () => clearInterval(t);
  }, [open, art.length]);
  const cur = art[n];
  const tap = (e) => { if (!open && matchMedia('(hover: none)').matches) { e.preventDefault(); onOpen(); } };
  return (
    <section className={`slit ${open ? 'open' : ''}`} onPointerEnter={(e) => e.pointerType === 'mouse' && onOpen()} onFocus={(e) => e.target.matches(':focus-visible') && onOpen()}>
      <div className="slit-art">
        {s.kind === 'indexer' ? <LightField kind={s.id} active={open} />
          : art.map((a, i) => <div key={a.id} className={`still ${i === n ? 'on' : ''}`} style={{ backgroundImage: `url("${tmdb(a.backdrop, 'w1280')}")` }} />)}
      </div>
      <a className="slit-link" href={`#/s/${s.id}`} aria-label={`${s.name}. ${s.tagline}`} onClick={tap} />
      <div className="slit-label"><Icon size={24} weight={open ? 'fill' : 'regular'} /><h2>{s.name}</h2></div>
      <div className="slit-more" aria-hidden={!open}>
        <p>{s.tagline}{cur && <span> On screen: {cur.title}</span>}</p>
        <div className="slit-moods">{s.moods.slice(0, 4).map((m) => <a key={m.id} href={`#/s/${s.id}/${m.id}`} tabIndex={open ? 0 : -1} className="pill">{m.name}</a>)}</div>
      </div>
    </section>
  );
}

export default function Home() {
  const { open, setArt, torrents } = useApp();
  const [on, setOn] = useState('movies');
  const [d, setD] = useState({ movies: [], tv: [], err: null });
  const reel = useRef(null);
  useEffect(() => {
    let live = true;
    Promise.allSettled([api('/discover/movies'), api('/discover/tv')]).then(([m, t]) => live && setD({ movies: m.value || [], tv: t.value || [], err: m.reason?.message || t.reason?.message || null }));
    return () => { live = false; };
  }, []);
  const art = { movies: d.movies.filter((x) => x.backdrop).slice(0, 5), tv: d.tv.filter((x) => x.backdrop).slice(0, 5) };
  useEffect(() => { setArt((on === 'tv' ? art.tv : art.movies)[0]?.backdrop || null); }, [on, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const mix = d.movies.slice(0, 10).flatMap((m, i) => [m, d.tv[i]]).filter(Boolean);
  useEffect(() => { const r = reel.current; if (r && mix.length) r.scrollLeft = (r.scrollWidth - r.clientWidth) * 0.22; }, [mix.length]);
  const active = torrents.filter((t) => stateOf(t) === 'Downloading').slice(0, 3);
  return (
    <div className="home">
      <h1 className="greet">{greet()}. <em>What&rsquo;s the mood?</em></h1>
      <div className="slits">{STREAMS.map((s) => <Slit key={s.id} s={s} open={on === s.id} onOpen={() => setOn(s.id)} art={art[s.id] || []} />)}</div>
      {d.err && !mix.length && <div className="note">{d.err}</div>}
      {mix.length > 0 && (
        <section className="now">
          <h2 className="page-pad">Popular right now</h2>
          <div className="reel" ref={reel}>{mix.map((x, i) => <div className="reel-cell" key={`${x.type}-${x.id}`}><Poster item={x} i={i} onOpen={open} /></div>)}</div>
        </section>
      )}
      {active.length > 0 && (
        <section className="arriving page-pad">
          <h2>Arriving</h2>
          <div className="arriving-list">{active.map((t) => (
            <a href="#/downloads" key={t.hash} className="arrive">
              <span>{parseRelease(t.name).name}</span><Beam value={t.progress} live />
              <small>{Math.round(t.progress * 100)}% at {fmtBytes(t.dlspeed)}/s, {fmtEta(t.eta)} left</small>
            </a>
          ))}</div>
          <a href="#/downloads" className="text-link">All downloads <ArrowRight size={16} /></a>
        </section>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Info, MagnifyingGlass, Play } from '@phosphor-icons/react';
import { api, tmdb } from '../api.js';
import { streamById } from '../data.js';
import { useApp } from '../App.jsx';
import { load } from '../lib/data.js';
import Card, { Bones } from './Card.jsx';
import Albums from './Albums.jsx';
import LightField from './LightField.jsx';
import Releases, { VpnBanner } from './Releases.jsx';
import MusicLibrary, { MusicAuto } from './MusicLibrary.jsx';
import GamesHere from './GamesHere.jsx';
import GameLibrary from './GameLibrary.jsx';

export function useDebounced(v, ms = 400) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
const Moods = ({ s, mood }) => (
  <nav className="chips" aria-label="Moods">{s.moods.map((m) => <a key={m.id} href={`#/s/${s.id}/${m.id}`} title={m.note} className={mood === m.id ? 'on' : ''} aria-current={mood === m.id || undefined}>{m.name}</a>)}</nav>
);

const asked = (mood) => (mood?.startsWith('find=') ? decodeURIComponent(mood.slice(5)) : '');
function VideoStream({ s, mood }) {
  const { open, play } = useApp(), art = useRef(null), more = useRef(null), busy = useRef(false);
  const m = s.moods.find((x) => x.id === mood) || s.moods[0], [q, setQ] = useState(() => asked(mood)), dq = useDebounced(q.trim());
  const [d, setD] = useState({ key: '', items: [], error: null, page: 0, end: false });
  const key = dq ? `q:${dq}` : m.id, loading = d.key !== key;
  // Anime is the TV and movie catalog narrowed by TMDB's anime keyword; a mood can switch to films
  const type = m.type || s.type, tag = (xs) => (s.anime ? xs.map((x) => ({ ...x, anime: true })) : xs);
  const get = (page) => {
    if (dq) return api(`/search?q=${encodeURIComponent(dq)}&type=${type}`).then(tag);
    const query = new URLSearchParams(); if (page > 1 || m.genre || s.keywords) query.set('page', page); if (m.genre) query.set('genre', m.genre); if (s.keywords) query.set('keywords', s.keywords);
    return load(`/discover/${m.discover || s.discover}${query.size ? `?${query}` : ''}`, 5 * 60 * 1000).then(tag);
  };
  useEffect(() => {
    let live = true; busy.current = false;
    get(1).then((items) => live && setD({ key, items, error: null, page: 1, end: !!dq || !items.length })).catch((e) => live && setD({ key, items: [], error: e.message, page: 1, end: true }));
    return () => { live = false; };
  }, [s.id, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!more.current || loading || d.end) return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || busy.current) return;
      busy.current = true;
      get(d.page + 1).then((xs) => setD((o) => {
        if (o.key !== key) return o;
        const have = new Set(o.items.map((x) => x.id));
        return { ...o, items: [...o.items, ...xs.filter((x) => !have.has(x.id))], page: o.page + 1, end: !xs.length };
      })).catch(() => setD((o) => (o.key === key ? { ...o, end: true } : o))).finally(() => { busy.current = false; });
    }, { rootMargin: '900px' });
    io.observe(more.current); return () => io.disconnect();
  }, [d, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const hero = !loading && !dq ? d.items.find((x) => x.backdrop) : null, rest = hero ? d.items.filter((x) => x !== hero) : d.items, have = hero?.status === 5;
  return (
    <div className="page">
      <header className="page-head"><h1>{s.name}</h1><label className="search"><MagnifyingGlass size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${s.name.toLowerCase()}`} placeholder={`Search ${s.name.toLowerCase()}`} /></label></header>
      {!dq && <Moods s={s} mood={m.id} />}
      {!dq && loading && <section className="hero small bone" />}
      {hero && (
        <section className="hero small">
          <div className="hero-art" key={hero.id} ref={art} style={{ backgroundImage: `url("${tmdb(hero.backdrop, 'w1280')}")` }} />
          <div className="hero-copy"><h2>{hero.title}</h2><p className="say">{hero.overview}</p>
            <div className="actions">{have && <button className="btn white" onClick={() => play(hero)}><Play size={19} weight="fill" />Play</button>}<button className={`btn ${have ? 'frost' : 'white'}`} onClick={() => open(hero, art.current)}><Info size={20} />More info</button></div>
          </div>
        </section>
      )}
      {dq && <h2 className="results">Results for &ldquo;{dq}&rdquo;</h2>}
      {loading ? <div className="grid"><Bones n={14} /></div> : d.error ? <div className="note">{d.error}</div>
        : !d.items.length ? <div className="empty"><h3>No matches</h3><p>Check the spelling, or try a shorter title.</p></div>
        : <div className="grid">{rest.map((x) => <Card key={x.id} item={x} />)}</div>}
      {!loading && !d.end && <div ref={more} className="more" />}
    </div>
  );
}

const MUSIC_TABS = [['find', 'Find releases'], ['auto', 'Get it automatically'], ['mine', 'My library']];
const GAME_TABS = [['find', 'Find games'], ['library', 'Game library'], ['here', 'Downloaded']];
function IndexerStream({ s, mood }) {
  const [q, setQ] = useState(() => asked(mood)), [run, setRun] = useState(() => asked(mood)), [tab, setTab] = useState('find');
  useEffect(() => { setRun(asked(mood)); setQ(asked(mood)); }, [mood]);
  const m = s.moods.find((x) => x.id === mood), query = run || m?.query || '', searching = !!run || !!m, audio = !['books', 'games'].includes(s.id);
  const auto = s.lidarr && tab === 'auto';
  return (
    <div className="page">
      <section className="field">
        <LightField kind={s.id} />
        <div className="field-copy">
          <h1>{s.name}</h1><p>{s.tagline}</p>
          {s.lidarr && <nav className="seg field-tabs" aria-label="Music">{MUSIC_TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>}
          {s.games && <nav className="seg field-tabs" aria-label="Games">{GAME_TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>}
          {tab !== 'mine' && tab !== 'library' && tab !== 'here' && (
            <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) setRun(q.trim()); }}>
              <label className="search large"><MagnifyingGlass size={21} /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label={auto ? 'Find an artist or album for Lidarr' : `Find ${s.name.toLowerCase()} to download`} placeholder={s.id === 'music' ? 'Artist, album or soundtrack' : s.id === 'games' ? 'Game title' : 'Title or author'} /></label>
              <button className={`btn ${q.trim() ? 'lit' : 'tile'}`} disabled={!q.trim()}>{auto ? 'Look up' : 'Find'}</button>
            </form>
          )}
        </div>
      </section>
      {s.games && tab === 'find' && <VpnBanner />}
      {tab === 'library' ? <GameLibrary />
        : tab === 'here' ? <GamesHere />
        : tab === 'mine' ? <MusicLibrary />
        : auto ? <MusicAuto query={run} />
        : (
          <>
            <Moods s={s} mood={run ? null : mood} />
            {searching && <section className="block"><div className="block-head"><h2>{run ? <>Results for &ldquo;{run}&rdquo;</> : m.name}</h2><a className="btn tile small" href={`#/s/${s.id}`} onClick={() => setRun('')}>Clear</a></div><Releases query={query} stream={s.id} sub={!run && m?.cats} vpnShown={!!s.games} /></section>}
            {audio && !searching && <section className="block"><h2>On this PC</h2><Albums kind={s.id} empty={<div className="empty"><h3>Nothing to play yet</h3><p>Search above or pick a mood. What you download plays right here.</p></div>} /></section>}
            {s.games && !searching && <GamesHere />}
          </>
        )}
    </div>
  );
}
export default function Stream({ id, mood }) {
  const s = streamById(id);
  return s.kind === 'video' ? <VideoStream key={id} s={s} mood={mood} /> : <IndexerStream key={id} s={s} mood={mood} />;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, DownloadSimple, FilmReel, Heart, Info, Lightning, Moon, PencilLine, Planet, Play, Smiley, Sparkle, X } from '@phosphor-icons/react';
import { fmtBytes, fmtEta, matchTitle, parseRelease, tmdb } from '../api.js';
import { GENRES, PRIMARY, SECONDARY, STREAMS } from '../data.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { playAlbum } from '../lib/audio.js';
import { inList, isStill, toggleList, usePrefs } from '../lib/prefs.js';
import Row, { Shelf } from './Row.jsx';
import Card from './Card.jsx';
import { STREAM_ICON } from './Nav.jsx';
import { AlbumCard } from './Albums.jsx';
import { ContinueShelf } from './People.jsx';

const MOOD_ICON = { feelgood: Smiley, adrenaline: Lightning, mind: Planet, heart: Heart, dark: Moon, animated: PencilLine, true: FilmReel };
const mood = (s, id) => `/discover/${s}?page=1&genre=${encodeURIComponent(STREAMS.find((x) => x.id === s).moods.find((x) => x.id === id).genre)}`;
export const HOME_ROWS = [['ready', 'Ready to watch'], ['list', 'My list'], ['arriving', 'Arriving now'], ['watched', 'Recently watched'], ['top', 'Top 10 movies right now'], ['moods', 'What are you in the mood for?'], ['anime', 'Popular anime'], ['music', 'Your music'], ['most', 'Most watched'], ['shows', 'Popular shows'], ['genres', 'Shelves by genre']];
const NAME = Object.fromEntries(HOME_ROWS);

// The big picture at the top: a few trending titles, taking turns.
function Billboard({ items }) {
  const { open, play } = useApp();
  const [n, setN] = useState(0), [hold, setHold] = useState(false), art = useRef(null);
  useEffect(() => {
    if (hold || items.length < 2 || isStill()) return undefined;
    const t = setInterval(() => !document.hidden && !document.body.classList.contains('locked') && setN((x) => (x + 1) % items.length), 9000);
    return () => clearInterval(t);
  }, [hold, items.length, n]);
  useEffect(() => { const x = items[(n + 1) % items.length]; if (x) new Image().src = tmdb(x.backdrop, 'w1280'); }, [n, items]);
  const x = items[n % items.length];
  if (!x) return <section className="hero bone" aria-label="Loading" />;
  const have = x.status === 5 || x.status === 4, more = () => open(x, art.current);
  return (
    <section className="hero" aria-label="Trending" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="hero-art" key={x.id} ref={art} style={{ backgroundImage: `url("${tmdb(x.backdrop, 'w1280')}")` }} />
      <div className="hero-copy" key={`c${x.id}`}>
        <p className="kicker">Trending {x.type === 'tv' ? 'show' : 'movie'}{x.year && <span>{x.year}</span>}{x.rating ? <span>{x.rating.toFixed(1)} out of 10</span> : null}</p>
        <h1>{x.title}</h1>
        <p className="say">{x.overview}</p>
        <div className="actions">
          {have ? <button className="btn white" onClick={() => play(x)}><Play size={20} weight="fill" />Play</button> : <button className="btn white" onClick={more}><Sparkle size={19} weight="fill" />Get it</button>}
          <button className="btn frost" onClick={more}><Info size={20} />More info</button>
        </div>
      </div>
      <div className="hero-pick" role="group" aria-label="Choose a title">
        {items.map((y, i) => <button key={`${y.type}${y.id}`} className={i === n % items.length ? 'on' : ''} onClick={() => setN(i)} aria-label={y.title} aria-pressed={i === n % items.length}><img src={tmdb(y.backdrop, 'w300')} alt="" draggable="false" /></button>)}
      </div>
    </section>
  );
}

// ---- Noir: the whole first screen is one film ----
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${MONTHS[+m[2] - 1]}, ${+m[3]}` : null; };
function Trailer({ id, title, onClose }) {
  const shut = useRef(null);
  useEffect(() => {
    shut.current?.focus();
    const k = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [onClose]);
  return createPortal(
    <div className="trailer-view" role="dialog" aria-modal="true" aria-label={`${title} trailer`} onClick={onClose}>
      <iframe src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`} title={`${title} trailer`} allow="autoplay; encrypted-media; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onClick={(e) => e.stopPropagation()} />
      <button ref={shut} className="trailer-x" aria-label="Close trailer" onClick={onClose}><X size={22} weight="bold" /></button>
    </div>, document.body);
}
function NoirHero({ items }) {
  const { open, play } = useApp(), prefs = usePrefs();
  const [n, setN] = useState(0), [hold, setHold] = useState(false), [tape, setTape] = useState(false), art = useRef(null);
  const x = items[n % (items.length || 1)];
  const d = useData(x ? `/details/${x.type}/${x.id}` : null, { maxAge: 30 * 60 * 1000 }).data;
  useEffect(() => {
    if (hold || tape || items.length < 2 || isStill()) return undefined;
    const t = setInterval(() => !document.hidden && !document.body.classList.contains('locked') && setN((v) => (v + 1) % items.length), 10000);
    return () => clearInterval(t);
  }, [hold, tape, items.length, n]);
  useEffect(() => { const y = items[(n + 1) % items.length]; if (y) new Image().src = tmdb(y.backdrop, 'original'); }, [n, items]);
  if (!x) return <section className="noir-hero bone" aria-label="Loading" />;
  const have = x.status === 5 || x.status === 4, more = () => open(x, art.current), saved = inList(x) && prefs.list;
  const genres = [...new Set((x.genres || []).map((g) => GENRES[g]).filter(Boolean))].slice(0, 2).join(', ');
  const line = d?.tagline ? `${d.tagline.replace(/\.$/, '')} (${x.year})` : `${x.type === 'tv' ? 'Series' : 'Film'}${x.year ? ` (${x.year})` : ''}`;
  return (
    <section className="noir-hero" aria-label="Featured" onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="noir-art" key={x.id} ref={art} style={{ backgroundImage: `url("${tmdb(x.backdrop, 'original')}")` }} />
      <div className="noir-copy" key={`c${x.id}`}>
        <p className="noir-meta">{dayOf(x.date) && <span>{dayOf(x.date)}</span>}{genres && <span>{genres}</span>}{!dayOf(x.date) && !genres && <span>{x.year}</span>}</p>
        <h1>{x.title}</h1>
        <p className="noir-line">{line}</p>
        <div className="noir-acts">
          {have ? <button className="noir-btn white" onClick={() => play(x)}><Play size={15} weight="fill" />Watch now</button>
            : <button className="noir-btn white" onClick={more}><Sparkle size={16} weight="fill" />Get it</button>}
          {d?.trailer ? <button className="noir-btn line" onClick={() => setTape(true)}>Trailer</button> : <button className="noir-btn line" onClick={more}>More info</button>}
        </div>
      </div>
      <div className="noir-pick">
        <div className="noir-thumbs" role="group" aria-label="Choose a title">
          {items.map((y, i) => <button key={`${y.type}${y.id}`} className={i === n % items.length ? 'on' : ''} onClick={() => setN(i)} aria-label={y.title} aria-pressed={i === n % items.length}><img src={tmdb(y.poster, 'w185')} alt="" draggable="false" /></button>)}
        </div>
        <span className="noir-bar" aria-hidden="true"><i style={{ width: `${100 / Math.max(items.length, 1)}%`, transform: `translateX(${(n % items.length) * 100}%)` }} /></span>
      </div>
      <div className="noir-round">
        <button className={saved ? 'on' : ''} aria-pressed={!!saved} aria-label={saved ? `Remove ${x.title} from My list` : `Add ${x.title} to My list`} title="My list" onClick={() => toggleList(x)}><Heart size={20} weight={saved ? 'fill' : 'regular'} /></button>
        <button aria-label={`More about ${x.title}`} title="More info" onClick={more}><Info size={21} /></button>
      </div>
      {tape && d?.trailer && <Trailer id={d.trailer} title={x.title} onClose={() => setTape(false)} />}
    </section>
  );
}

// ---- Neon Plum: what's moving, moods and where you left off, beside the hero ----
function PlumAside({ coming, mine, seen, ready }) {
  const { open } = useApp(), art = useRef(null);
  const speed = coming.reduce((a, t) => a + (t.dlspeed || 0), 0);
  const last = seen?.recent?.find((r) => r.id) || null, alt = !last && ready[0];
  return (
    <aside className="plum-aside" aria-label="At a glance">
      <section className="plum-card">
        <header><h2>Downloading</h2>{speed > 0 && <small>{fmtBytes(speed)}/s</small>}</header>
        {coming.length ? coming.slice(0, 3).map((t) => { const m = matchTitle(t.name, mine), p = parseRelease(t.name); return (
          <a key={t.hash} className="plum-dl" href="#/downloads">
            {m?.poster ? <img src={tmdb(m.poster, 'w92')} alt="" /> : <span className="noart"><DownloadSimple size={18} /></span>}
            <span><b>{m?.title || p.name}</b><small>{Math.round(t.progress * 100)}% · {t.dlspeed ? `${fmtEta(t.eta)} left` : 'Waiting'}</small><span className="line"><i style={{ transform: `scaleX(${t.progress})` }} /></span></span>
          </a>); }) : <p className="soft plum-none">Nothing downloading. <a href="#/downloads">Downloads<ArrowRight size={13} /></a></p>}
      </section>
      <section className="plum-card">
        <header><h2>Browse by mood</h2></header>
        <div className="plum-moods">{STREAMS[0].moods.slice(1, 7).map((m) => <a key={m.id} href={`#/s/movies/${m.id}`}>{m.name}</a>)}</div>
      </section>
      {(last || alt) && (
        <section className="plum-card plum-cont">
          <button className="plum-cont-art" ref={art} onClick={() => open(last ? { id: last.id, type: last.type, title: last.title } : alt, art.current)} aria-label={`Continue ${last?.title || alt.title}`}
            style={{ backgroundImage: `url("${last?.art || tmdb(alt.backdrop, 'w780')}")` }}>
            <small>{last ? 'Continue watching' : 'Ready to watch'}</small><span className="plum-play"><Play size={20} weight="fill" /></span>
          </button>
          <div className="plum-cont-copy"><b>{last?.title || alt.title}</b><small>{last?.sub || alt.year}</small>
            {last?.percent != null && <span className="line"><i style={{ transform: `scaleX(${Math.min(last.percent, 100) / 100})` }} /></span>}</div>
        </section>
      )}
    </aside>
  );
}

// From Tautulli: what was played in Plex lately, and what gets played most.
function Watched({ x }) {
  const { open } = useApp(), art = useRef(null), can = !!x.id;
  const Tag = can ? 'button' : 'div';
  return (
    <article className="card wide watched">
      <Tag className="card-hit" {...(can ? { onClick: () => open({ id: x.id, type: x.type, title: x.title }, art.current), 'aria-label': x.title } : {})}>
        <span className="art" ref={art}>{x.art ? <img src={x.art} alt="" loading="lazy" decoding="async" draggable="false" /> : <span className="noart">{x.title}</span>}</span>
        <span className="over"><b>{x.title}</b><small>{x.sub}</small></span>
        {x.percent != null && x.percent < 95 && <span className="thin"><i style={{ transform: `scaleX(${x.percent / 100})` }} /></span>}
      </Tag>
    </article>
  );
}

function Arriving({ t, mine }) {
  const p = parseRelease(t.name), m = matchTitle(t.name, mine);
  return (
    <a className="arrive tile" href="#/downloads">
      {m?.poster ? <img src={tmdb(m.poster, 'w185')} alt="" /> : <span className="noart"><DownloadSimple size={20} /></span>}
      <span><b>{m?.title || p.name}</b><small>{t.dlspeed ? `${fmtBytes(t.dlspeed)}/s, ${fmtEta(t.eta)} left` : 'Waiting'}</small><span className="line"><i style={{ transform: `scaleX(${t.progress})` }} /></span></span>
      <em>{Math.round(t.progress * 100)}%</em>
    </a>
  );
}

export default function Home({ guest = false }) {
  const { hidden, look = 'plum', list = [] } = usePrefs();
  const trend = useData('/trending', { maxAge: 5 * 60 * 1000 }), lib = useData('/library/movies'), tv = useData('/library/tv');
  // Guests: no downloads list, no watch stats, no music page (those are the owner's)
  const dl = useData(guest ? null : '/downloads', { every: 6000 }), music = useData(guest ? null : '/audio/music', { maxAge: 60000 });
  const seen = useData(!guest && (!hidden.includes('watched') || !hidden.includes('most')) ? '/watched' : null, { maxAge: 5 * 60 * 1000 });
  const top = useMemo(() => (trend.data || []).slice(0, 6), [trend.data]);
  const mine = useMemo(() => [...(lib.data || []), ...(tv.data || [])], [lib.data, tv.data]);
  const ready = useMemo(() => mine.filter((x) => x.have).sort((a, b) => new Date(b.added) - new Date(a.added)), [mine]);
  const coming = (dl.data || []).filter((t) => t.progress < 1 && !/error|missing/i.test(t.state));
  const on = (k) => !hidden.includes(k);
  return (
    <div className={`home look-${look}`}>
      {trend.error && !trend.data ? <div className="page"><div className="note">{trend.error}</div></div>
        : look === 'noir' ? <NoirHero items={top} />
        : look === 'plum' ? <div className="plum-top"><Billboard items={top} /><PlumAside coming={coming} mine={mine} seen={seen.data} ready={ready} /></div>
        : <Billboard items={top} />}
      <nav className="streams" aria-label="Browse">
        {PRIMARY.filter((s) => !guest || s.kind === 'video').map((s) => { const I = STREAM_ICON[s.id]; return <a key={s.id} href={`#/s/${s.id}`} className={`big st-${s.id}`}><I size={30} weight="duotone" /><span><b>{s.name}</b><small>{s.tagline}</small></span></a>; })}
        {SECONDARY.filter((s) => !guest || s.kind === 'video').map((s) => { const I = STREAM_ICON[s.id]; return <a key={s.id} href={`#/s/${s.id}`}><I size={20} weight="duotone" /><span>{s.name}</span></a>; })}
      </nav>
      <ContinueShelf />
      {on('ready') && ready.length > 0 && <Shelf title={NAME.ready} href="#/library">{ready.slice(0, 20).map((x) => <Card key={`${x.type}${x.id}`} item={x} shape="wide" owned />)}</Shelf>}
      {on('list') && list.length > 0 && <Shelf title={NAME.list}>{list.map((x) => <Card key={`${x.type}${x.id}`} item={x} />)}</Shelf>}
      {on('arriving') && coming.length > 0 && <Shelf title={NAME.arriving} href="#/downloads">{coming.slice(0, 10).map((t) => <Arriving key={t.hash} t={t} mine={mine} />)}</Shelf>}
      {on('watched') && seen.data?.recent?.length > 0 && <Shelf title={NAME.watched}>{seen.data.recent.map((x) => <Watched key={x.key} x={x} />)}</Shelf>}
      {on('top') && <Row title={NAME.top} path="/discover/movies" href="#/s/movies" ranked />}
      {on('moods') && (
        <section className="shelf moods">
          <h2>{NAME.moods}</h2>
          <div className="mood-grid">{STREAMS[0].moods.slice(1).map((m) => { const I = MOOD_ICON[m.id]; return <a key={m.id} href={`#/s/movies/${m.id}`} className="mood"><b>{m.name}</b><small>{m.note}</small><I size={78} weight="duotone" aria-hidden="true" /></a>; })}</div>
        </section>
      )}
      {on('anime') && <Row title={NAME.anime} path="/discover/tv?page=1&keywords=210024" href="#/s/anime" anime />}
      {on('shows') && <Row title={NAME.shows} path="/discover/tv" href="#/s/tv" />}
      {on('music') && music.data?.length > 0 && <Shelf title={NAME.music} href="#/s/music">{music.data.slice(0, 14).map((a) => <AlbumCard key={a.id} a={a} onPlay={() => playAlbum(a)} />)}</Shelf>}
      {on('most') && seen.data?.top?.length > 0 && <Shelf title={NAME.most}>{seen.data.top.map((x) => <Watched key={x.key} x={x} />)}</Shelf>}
      {on('genres') && (
        <>
          <Row title="Light and easy" path={mood('movies', 'feelgood')} href="#/s/movies/feelgood" shape="wide" />
          <Row title="Fast and loud" path={mood('movies', 'adrenaline')} href="#/s/movies/adrenaline" />
          <Row title="Crime and mystery shows" path={mood('tv', 'dark')} href="#/s/tv/dark" shape="wide" />
          <Row title="Big ideas, big twists" path={mood('movies', 'mind')} href="#/s/movies/mind" />
          <Row title="Drawn worlds" path={mood('tv', 'animated')} href="#/s/tv/animated" />
          <Row title="Real people, real events" path={mood('movies', 'true')} href="#/s/movies/true" shape="wide" />
        </>
      )}
    </div>
  );
}

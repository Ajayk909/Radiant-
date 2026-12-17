import { useEffect, useMemo, useRef, useState } from 'react';
import { DownloadSimple, FilmReel, Heart, Info, Lightning, Moon, PencilLine, Planet, Play, Smiley, Sparkle } from '@phosphor-icons/react';
import { fmtBytes, fmtEta, matchTitle, parseRelease, tmdb } from '../api.js';
import { PRIMARY, SECONDARY, STREAMS } from '../data.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { useRecent } from '../lib/play.js';
import { playAlbum } from '../lib/audio.js';
import { isStill, usePrefs } from '../lib/prefs.js';
import Row, { Shelf } from './Row.jsx';
import Card from './Card.jsx';
import { STREAM_ICON } from './Nav.jsx';
import { AlbumCard } from './Albums.jsx';

const MOOD_ICON = { feelgood: Smiley, adrenaline: Lightning, mind: Planet, heart: Heart, dark: Moon, animated: PencilLine, true: FilmReel };
const mood = (s, id) => `/discover/${s}?page=1&genre=${encodeURIComponent(STREAMS.find((x) => x.id === s).moods.find((x) => x.id === id).genre)}`;
export const HOME_ROWS = [['recent', 'Jump back in'], ['ready', 'Ready to watch'], ['arriving', 'Arriving now'], ['watched', 'Recently watched'], ['top', 'Top 10 movies right now'], ['moods', 'What are you in the mood for?'], ['anime', 'Popular anime'], ['music', 'Your music'], ['most', 'Most watched'], ['shows', 'Popular shows'], ['genres', 'Shelves by genre']];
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

export default function Home() {
  const { hidden } = usePrefs(), recent = useRecent();
  const trend = useData('/trending', { maxAge: 5 * 60 * 1000 }), lib = useData('/library/movies'), tv = useData('/library/tv');
  const dl = useData('/downloads', { every: 6000 }), music = useData('/audio/music', { maxAge: 60000 });
  const seen = useData(!hidden.includes('watched') || !hidden.includes('most') ? '/watched' : null, { maxAge: 5 * 60 * 1000 });
  const top = useMemo(() => (trend.data || []).slice(0, 6), [trend.data]);
  const mine = useMemo(() => [...(lib.data || []), ...(tv.data || [])], [lib.data, tv.data]);
  const ready = useMemo(() => mine.filter((x) => x.have).sort((a, b) => new Date(b.added) - new Date(a.added)), [mine]);
  const coming = (dl.data || []).filter((t) => t.progress < 1 && !/error|missing/i.test(t.state));
  const on = (k) => !hidden.includes(k);
  return (
    <div className="home">
      {trend.error && !trend.data ? <div className="page"><div className="note">{trend.error}</div></div> : <Billboard items={top} />}
      <nav className="streams" aria-label="Browse">
        {PRIMARY.map((s) => { const I = STREAM_ICON[s.id]; return <a key={s.id} href={`#/s/${s.id}`} className={`big st-${s.id}`}><I size={30} weight="duotone" /><span><b>{s.name}</b><small>{s.tagline}</small></span></a>; })}
        {SECONDARY.map((s) => { const I = STREAM_ICON[s.id]; return <a key={s.id} href={`#/s/${s.id}`}><I size={20} weight="duotone" /><span>{s.name}</span></a>; })}
      </nav>
      {on('recent') && recent.length > 0 && <Shelf title={NAME.recent}>{recent.map((x) => <Card key={`${x.type}${x.id}`} item={x} shape="wide" owned={mine.some((m) => m.have && m.id === x.id && m.type === x.type)} />)}</Shelf>}
      {on('ready') && ready.length > 0 && <Shelf title={NAME.ready} href="#/library">{ready.slice(0, 20).map((x) => <Card key={`${x.type}${x.id}`} item={x} shape="wide" owned />)}</Shelf>}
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

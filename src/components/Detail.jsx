import { useEffect, useRef, useState } from 'react';
import { CaretDown, Check, ClosedCaptioning, FilmReel, Lightning, ListMagnifyingGlass, Play, Star, Trash, X } from '@phosphor-icons/react';
import { api, fmtBytes, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { useDialog } from './Sheet.jsx';
import Releases from './Releases.jsx';
import Card from './Card.jsx';

// What Bazarr has found. Only shown for titles on this PC.
function Subs({ type, id }) {
  const { data } = useData(`/subtitles/${type}/${id}`, { maxAge: 5 * 60 * 1000 });
  if (!data) return null;
  const text = data.kind === 'tv'
    ? (data.missing ? `${data.missing} of ${data.episodes} episodes still need ${data.profile || 'English'} subtitles. Bazarr keeps looking.` : `Subtitles for all ${data.episodes} episodes.`)
    : data.missing?.length && data.embedded && data.missing.every((l) => data.have?.includes(l)) ? `${data.missing.join(', ')} subtitles are inside the file. Bazarr is also looking for a separate copy.`
    : data.missing?.length ? `Bazarr is still looking for ${data.missing.join(', ')} subtitles.${data.have?.length ? ` Has ${data.have.join(', ')}${data.embedded ? ' (inside the file)' : ''}.` : ''}`
    : data.have?.length ? `${data.have.join(', ')} subtitles${data.embedded ? ', inside the file' : ''}.` : 'No subtitles yet.';
  const ok = data.kind === 'tv' ? !data.missing : !data.missing?.length || (data.embedded && data.missing.every((l) => data.have?.includes(l)));
  return <p className={`subs ${ok ? 'ok' : ''}`}><ClosedCaptioning size={18} weight={ok ? 'fill' : 'duotone'} />{text}</p>;
}

function Episodes({ item, files }) {
  const { play } = useApp(), seasons = [...new Set(files.map((f) => f.season))], [s, setS] = useState(seasons[0]);
  return (
    <section className="block">
      <div className="block-head">
        <h2>Episodes on this PC</h2>
        {seasons.length > 1 && <div className="seg">{seasons.map((n) => <button key={n} className={n === s ? 'on' : ''} aria-pressed={n === s} onClick={() => setS(n)}>{n ? `Season ${n}` : 'Specials'}</button>)}</div>}
      </div>
      <ul className="files">{files.filter((f) => f.season === s).map((f) => <li key={f.file}><button onClick={() => play({ ...item, file: f })}><Play size={16} weight="fill" /><span>{f.label}</span><small>{fmtBytes(f.size)}</small></button></li>)}</ul>
    </section>
  );
}

export default function Detail({ item }) {
  const { close, play, remove, guest, me: who } = useApp(), box = useDialog(close), relRef = useRef(null);
  // Smart search: the season and episode picker with sorted results (shows and anime). Off: the plain list, as before.
  const [smart, setSmart] = useState(() => { try { return localStorage.getItem('radiant.smart') !== 'off'; } catch { return true; } });
  const flipSmart = () => setSmart((v) => { try { localStorage.setItem('radiant.smart', v ? 'off' : 'on'); } catch { /* private mode */ } return !v; });
  // Where to look for releases: 'torbox' (instant, only what TorBox has) or 'indexers' (everything, slower)
  const [rel, setRel] = useState(null), [req] = useState(null), [tape, setTape] = useState(false);
  const { data } = useData(`/details/${item.type}/${item.id}`, { maxAge: 60000 });
  const d = { ...item, ...data, poster: data?.poster || item.poster, backdrop: data?.backdrop || item.backdrop };
  const owned = d.status === 5 || d.status === 4 || item.have > 0;
  const { data: files } = useData(owned ? `/files?type=${item.type}&id=${item.id}` : null, { maxAge: 60000 });
  const { data: like } = useData(data ? `/similar/${item.type}/${item.id}` : null, { maxAge: 10 * 60 * 1000 });
  useEffect(() => { if (rel) relRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [rel]);
  // TorBox: start its search in the background as soon as the page opens, so the list is ready (or nearly) when tapped
  const { data: tbs } = useData('/torbox', { maxAge: 60000 });
  const relQuery = item.type === 'movie' && d.year ? `${d.title} ${d.year}` : d.title, relStream = item.anime ? 'anime' : item.type === 'tv' ? 'tv' : 'movies';
  useEffect(() => {
    if (!tbs?.connected || !data || !d.title) return;
    const q = new URLSearchParams({ q: relQuery, stream: relStream, source: 'torbox', tmdbId: item.id, mediaType: item.type, warm: '1' });
    if (item.type === 'tv' && smart) q.set('place', '1');
    api(`/releases?${q}`).catch(() => {});
  }, [tbs?.connected, !!data]); // eslint-disable-line react-hooks/exhaustive-deps
  const me = { id: item.id, type: item.type, title: d.title, poster: d.poster, backdrop: d.backdrop, year: d.year };
  const asked = req === 'done' || [2, 3].includes(d.status), one = files?.length === 1 && files[0];
  const facts = [d.year, d.runtime ? `${Math.floor(d.runtime / 60) ? `${Math.floor(d.runtime / 60)}h ` : ''}${d.runtime % 60}m` : null, d.seasons ? `${d.seasons} season${d.seasons > 1 ? 's' : ''}` : null, d.genres?.slice(0, 3).join(', ')].filter(Boolean);
  return (
    <div className="scrim tall" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="title" role="dialog" aria-modal="true" aria-label={d.title} tabIndex={-1} ref={box}>
        <div className="title-top">
          <div className="title-art" style={{ backgroundImage: `url("${tmdb(d.backdrop || d.poster, d.backdrop ? 'w1280' : 'w780')}")` }} />
          {tape && d.trailer && <iframe className="tape" src={`https://www.youtube-nocookie.com/embed/${d.trailer}?autoplay=1&rel=0`} title={`${d.title} trailer`} allow="autoplay; encrypted-media; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
          <button className="btn frost round title-x" onClick={close} aria-label="Close"><X size={20} weight="bold" /></button>
          {!tape && <div className="title-name"><h1>{d.title}</h1>{d.tagline && <p>{d.tagline}</p>}</div>}
        </div>
        <div className="title-body">
          <div className="actions">
            {owned ? <span className="split"><button className="btn lit" onClick={() => play(me)}><Play size={18} weight="fill" />Play</button><button className="btn lit" onClick={() => play(me, { ask: true })} aria-label="Choose a player" title="Choose a player"><CaretDown size={16} weight="bold" /></button></span>
              : asked ? <span className="btn done"><Check size={18} weight="bold" />Requested</span> : null}
            {(!guest || who?.torbox) && <button className={`btn ${rel === 'torbox' ? 'lit' : 'tile'} tb-search`} onClick={() => setRel('torbox')} aria-pressed={rel === 'torbox'} title="Only releases TorBox has cached: they play straight away"><Lightning size={18} weight="fill" />TorBox search</button>}
            {!guest && <button className={`btn ${rel === 'indexers' ? 'lit' : 'tile'}`} onClick={() => setRel('indexers')} aria-pressed={rel === 'indexers'} title="Everything your indexers find (slower)"><ListMagnifyingGlass size={18} />Releases from indexers</button>}
            {item.type === 'tv' && <button className={`btn tile smart-switch ${smart ? 'on' : ''}`} role="switch" aria-checked={smart} onClick={flipSmart} title={smart ? 'On: pick a season or episode, results sorted into groups' : 'Off: every result in one list, as it comes from your indexers'}><i aria-hidden="true" />Smart search</button>}
            {d.trailer && <button className="btn tile" onClick={() => { setTape(!tape); box.current.scrollTo({ top: 0, behavior: 'smooth' }); }}><FilmReel size={18} />{tape ? 'Close trailer' : 'Trailer'}</button>}
            {owned && !guest && <button className="btn tile bin" onClick={() => remove(me)}><Trash size={18} />Delete</button>}
          </div>
          <div className="title-cols">
            <div>
              <p className="facts">{d.rating ? <span className="star"><Star size={15} weight="fill" />{d.rating.toFixed(1)}</span> : null}{facts.map((f) => <span key={f}>{f}</span>)}</p>
              <p className="overview">{d.overview}</p>
              {owned && !guest && <Subs type={item.type} id={item.id} />}
              {one && <p className="soft">On this PC: {[one.quality, one.codec, one.audio, fmtBytes(one.size)].filter(Boolean).join(', ')}</p>}
            </div>
            {d.cast?.length > 0 && <ul className="cast" aria-label="Cast">{d.cast.slice(0, 6).map((c) => <li key={c.name + c.as}>{c.photo ? <img src={c.photo} alt="" loading="lazy" /> : <span>{c.name[0]}</span>}<div><b>{c.name}</b><small>{c.as}</small></div></li>)}</ul>}
          </div>
          {item.type === 'tv' && files?.length > 0 && <Episodes item={me} files={files} />}
          {rel && <section className="block" ref={relRef}><h2>{rel === 'torbox' ? 'On TorBox' : 'From your indexers'}</h2><Releases key={rel} source={rel} onIndexers={guest ? undefined : () => setRel('indexers')} query={relQuery} stream={relStream} mediaType={item.type} tmdbId={item.id} smart={smart} /></section>}
          {like?.length > 0 && <section className="block"><h2>More like this</h2><div className="grid">{like.slice(0, 12).map((x) => <Card key={x.id} item={x} />)}</div></section>}
        </div>
      </div>
    </div>
  );
}

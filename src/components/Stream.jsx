import { useEffect, useRef, useState } from 'react';
import { MagnifyingGlass, ArrowRight } from '@phosphor-icons/react';
import { api } from '../api.js';
import { streamById } from '../data.js';
import { useApp } from '../App.jsx';
import Poster, { LitGrid, SkeletonGrid } from './Poster.jsx';
import LightField from './LightField.jsx';
import Releases from './Releases.jsx';

export function useDebounced(v, ms = 400) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

// Moods are set large, like a marquee board: the chosen one is lit.
function Moods({ s, mood }) {
  const ref = useRef(null);
  useEffect(() => {
    const box = ref.current, el = box?.querySelector('.on');
    if (el) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [mood]);
  return (
    <nav className="moods" ref={ref} aria-label="Moods">
      {s.moods.map((m) => <a key={m.id} href={`#/s/${s.id}/${m.id}`} title={m.note} className={mood === m.id ? 'on' : ''} aria-current={mood === m.id || undefined}>{m.name}</a>)}
    </nav>
  );
}

function VideoStream({ s, mood }) {
  const { open, setArt } = useApp();
  const m = s.moods.find((x) => x.id === mood) || s.moods[0];
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const [d, setD] = useState({ key: '', items: [], error: null, page: 0, end: false });
  const more = useRef(null), busy = useRef(false);
  const key = dq ? `q:${dq}` : m.id, loading = d.key !== key;
  const fetchPage = (page) => (dq ? api(`/search?q=${encodeURIComponent(dq)}&type=${s.type}`)
    : api(`/discover/${s.discover}?page=${page}${m.genre ? `&genre=${encodeURIComponent(m.genre)}` : ''}`));

  useEffect(() => {
    let live = true; busy.current = false;
    fetchPage(1).then((items) => live && setD({ key, items, error: null, page: 1, end: !!dq || !items.length }))
      .catch((e) => live && setD({ key, items: [], error: e.message, page: 1, end: true }));
    return () => { live = false; };
  }, [s.id, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!more.current || loading || d.end) return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || busy.current) return;
      busy.current = true;
      fetchPage(d.page + 1).then((xs) => setD((o) => {
        if (o.key !== key) return o;
        const have = new Set(o.items.map((x) => x.id));
        return { ...o, items: [...o.items, ...xs.filter((x) => !have.has(x.id))], page: o.page + 1, end: !xs.length };
      })).catch(() => setD((o) => (o.key === key ? { ...o, end: true } : o))).finally(() => { busy.current = false; });
    }, { rootMargin: '700px' });
    io.observe(more.current);
    return () => io.disconnect();
  }, [d, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const hero = !loading && !dq ? d.items.find((x) => x.backdrop) : null;
  useEffect(() => { setArt(hero?.backdrop || d.items[0]?.poster || null); }, [hero, d.items, setArt]);
  const rest = hero ? d.items.filter((x) => x !== hero) : d.items;
  return (
    <>
      <div className={`marquee ${dq ? 'small' : ''}`}>
        {hero && <div className="marquee-art" key={hero.id} style={{ backgroundImage: `url("${hero.backdrop}")` }} />}
        <div className="marquee-top page-pad">
          <h1>{s.name}</h1>
          <label className="search"><MagnifyingGlass size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${s.name.toLowerCase()}`} placeholder={`Search ${s.name.toLowerCase()}`} /></label>
        </div>
        {!dq && <Moods s={s} mood={m.id} />}
        {!dq && (
          <div className="marquee-copy page-pad" key={hero?.id || 'wait'}>
            {hero && <><h2>{hero.title}</h2><p>{hero.overview}</p><button className="btn lit" onClick={() => open(hero)}>See more <ArrowRight size={18} weight="bold" /></button></>}
          </div>
        )}
      </div>
      <div className="page-pad after-marquee">
        {dq && <h2 className="results">Results for &ldquo;{dq}&rdquo;</h2>}
        {loading ? <SkeletonGrid /> : d.error ? <div className="note">{d.error}</div>
          : !d.items.length ? <div className="empty"><h3>No matches</h3><p>Check the spelling, or try a shorter title.</p></div>
          : <LitGrid>{rest.map((it, i) => <Poster key={it.id} item={it} i={i % 20} onOpen={open} />)}</LitGrid>}
        {!loading && !d.end && <div ref={more} className="more" />}
      </div>
    </>
  );
}

function IndexerStream({ s, mood }) {
  const [q, setQ] = useState(''), [run, setRun] = useState('');
  useEffect(() => { setRun(''); setQ(''); }, [mood]);
  const m = s.moods.find((x) => x.id === mood), query = run || m?.query || '';
  return (
    <>
      <div className={`marquee field ${query ? 'small' : ''}`}>
        <LightField kind={s.id} active />
        <div className="marquee-top page-pad"><h1>{s.name}</h1></div>
        <Moods s={s} mood={run ? null : mood} />
        <form className="page-pad big-search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) setRun(q.trim()); }}>
          <label className="search large"><MagnifyingGlass size={22} /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${s.name.toLowerCase()}`} placeholder={s.id === 'music' ? 'Artist, album or soundtrack' : 'Title or author'} /></label>
          <button className="btn lit" disabled={!q.trim()}>Search</button>
        </form>
      </div>
      {query && <div className="page-pad after-marquee"><h2 className="results">{run ? <>Results for &ldquo;{run}&rdquo;</> : m.name}</h2><Releases query={query} stream={s.id} /></div>}
    </>
  );
}
export default function Stream({ id, mood }) {
  const s = streamById(id);
  return s.kind === 'video' ? <VideoStream s={s} mood={mood} /> : <IndexerStream s={s} mood={mood} />;
}

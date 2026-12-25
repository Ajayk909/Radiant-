import { lazy, Suspense, useMemo, useState } from 'react';
import { HandWaving, MagnifyingGlass } from '@phosphor-icons/react';
import { fmtBytes, matchTitle } from '../api.js';
import { useApp } from '../App.jsx';
import { AskSheet, ContinueShelf, MyAsks } from './People.jsx';
import { useData } from '../lib/data.js';
import Card, { Bones } from './Card.jsx';
import Albums from './Albums.jsx';
import { Shelf } from './Row.jsx';
import { groupBy, More, useView, ViewSwitch } from './LibKit.jsx';

const Books = lazy(() => import('./Books.jsx'));

// Movies, shows and anime are split apart, and each opens as shelves (newest, then by genre) or as one grid.
const TABS = [['movies', 'Movies'], ['tv', 'Shows'], ['anime', 'Anime'], ['music', 'Music'], ['books', 'Books'], ['audiobooks', 'Audiobooks']];
const SORT = {
  added: ['Newest first', (a, b) => new Date(b.added) - new Date(a.added)], title: ['A to Z', (a, b) => a.title.localeCompare(b.title)],
  size: ['Largest first', (a, b) => b.size - a.size], year: ['Release year', (a, b) => (b.year || 0) - (a.year || 0)],
};
// Genre names from Radarr/Sonarr, a little shorter for shelf titles
const NICE = { 'Science Fiction': 'Sci-fi', 'Sci-Fi & Fantasy': 'Sci-fi & fantasy', 'Action & Adventure': 'Action & adventure', 'Suspense': 'Thriller', 'Mini-Series': 'Mini-series' };
const nice = (g) => NICE[g] || g;

function Titles({ kind, guest }) {
  const { remove } = useApp(), what = kind === 'movies' ? 'movie' : kind === 'anime' ? 'anime' : 'show';
  const { data: raw, error } = useData(kind === 'movies' ? '/library/movies' : '/library/tv'), { data: dl } = useData(guest ? null : '/downloads', { every: 8000 });
  const data = useMemo(() => raw && (kind === 'movies' ? raw : raw.filter((x) => (kind === 'anime') === !!x.anime)), [raw, kind]);
  const [view, setView] = useView(), [genre, setGenre] = useState(null);
  const [show, setShow] = useState('all'), [sort, setSort] = useState('added'), [q, setQ] = useState('');
  const rising = useMemo(() => {
    const m = {};
    for (const t of dl || []) { const x = t.progress < 1 && matchTitle(t.name, data || []); if (x) m[x.libId] = Math.max(m[x.libId] || 0, t.progress); }
    return m;
  }, [dl, data]);
  if (error && !data) return <div className="note">{error}</div>;
  if (!data) return <div className="grid"><Bones n={12} /></div>;
  if (!data.length) {
    if (guest) return <div className="empty"><h3>No {what === 'anime' ? 'anime' : `${what}s`} here yet</h3><p>When the owner adds some, they appear here.</p></div>;
    if (kind === 'anime') return <div className="empty"><h3>No anime yet</h3><p>Shows in your anime folder, or marked as anime in Sonarr, show up here.</p><a className="btn lit" href="#/s/anime">Find anime</a></div>;
    return <div className="empty"><h3>No {what}s yet</h3><p>Ask for a {what} and it will appear here when it arrives.</p><a className="btn lit" href={`#/s/${kind}`}>Find a {what}</a></div>;
  }
  const note = (x) => (x.have ? [kind !== 'movies' ? `${x.have} of ${x.total} episodes` : x.year, fmtBytes(x.size)].filter(Boolean).join(', ') : rising[x.libId] != null ? `${Math.round(rising[x.libId] * 100)}% here` : 'Wanted');
  const card = (x) => <Card key={x.libId} item={x} owned={!!x.have} dim={!x.have} note={note(x)} progress={rising[x.libId]} onDelete={x.id && !guest ? remove : undefined} />;
  const here = data.filter((x) => x.have), open = (g) => { setGenre(g); setView('grid'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  if (view === 'shelves') {
    const recent = [...here].sort(SORT.added[1]).slice(0, 18), wanted = guest ? [] : data.filter((x) => !x.have);
    const { big, small } = groupBy(here, (x) => x.genres);
    return (
      <>
        <div className="bar-row"><ViewSwitch view={view} setView={setView} /><span className="soft">{here.length} ready{wanted.length ? `, ${wanted.length} on the way` : ''} · {fmtBytes(data.reduce((a, x) => a + x.size, 0))}</span></div>
        <div className="lib-shelves">
          {recent.length > 0 && <Shelf title={<More label="Recently added" n={here.length} onClick={() => open(null)} />}>{recent.map(card)}</Shelf>}
          {wanted.length > 0 && <Shelf title={<More label="On the way" n={wanted.length} onClick={() => { setShow('wanted'); open(null); }} />}>{wanted.map(card)}</Shelf>}
          {big.map(([g, xs]) => <Shelf key={g} title={<More label={nice(g)} n={xs.length} onClick={() => open(g)} />}>{xs.slice(0, 24).map(card)}</Shelf>)}
          {small.length > 0 && (
            <section className="shelf genre-more"><h2>More genres</h2><div className="chips">{small.map(([g, xs]) => <button key={g} className="chip" onClick={() => open(g)}>{nice(g)} <small>{xs.length}</small></button>)}</div></section>
          )}
        </div>
      </>
    );
  }

  const word = q.trim().toLowerCase(), genres = groupBy(here.length ? here : data, (x) => x.genres, 1).big.map(([g]) => g);
  const list = data.filter((x) => (guest ? x.have : show === 'all' || (show === 'here') === !!x.have) && (!genre || x.genres?.includes(genre)) && x.title.toLowerCase().includes(word)).sort(SORT[sort][1]);
  return (
    <>
      <div className="bar-row">
        <ViewSwitch view={view} setView={setView} />
        {!guest && <div className="seg">{[['all', `All ${data.length}`], ['here', `Ready ${here.length}`], ['wanted', `Wanted ${data.length - here.length}`]].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>}
        <label className="pick">Sort<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="search"><MagnifyingGlass size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${what === 'anime' ? 'anime' : `${what}s`}`} aria-label="Filter" /></label>
      </div>
      {genres.length > 1 && (
        <div className="chips genre-chips" role="group" aria-label="Genre">
          <button className={`chip ${!genre ? 'on' : ''}`} aria-pressed={!genre} onClick={() => setGenre(null)}>All</button>
          {genres.map((g) => <button key={g} className={`chip ${genre === g ? 'on' : ''}`} aria-pressed={genre === g} onClick={() => setGenre(genre === g ? null : g)}>{nice(g)}</button>)}
        </div>
      )}
      {list.length ? <div className="grid">{list.map(card)}</div>
        : <div className="empty"><h3>Nothing matches</h3><p>Try another genre or a shorter word.</p></div>}
    </>
  );
}

export default function Library({ tab, guest = false }) {
  const { me } = useApp(), [asking, setAsking] = useState(false);
  const tabs = guest ? TABS.filter(([k]) => me?.libraries?.includes(k)) : TABS;
  const kind = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0] || 'movies', audio = kind === 'music' ? 'music' : 'audiobooks';
  if (guest && !tabs.length) return <div className="page"><div className="empty"><h3>Nothing is shared with you right now</h3><p>Ask the owner to share a library again.</p></div></div>;
  return (
    <div className="page">
      <header className="page-head"><h1>{guest ? `Hi ${me?.name || ''}`.trim() : 'My library'}</h1><nav className="seg lib-tabs" aria-label="Library">{tabs.map(([k, l]) => <a key={k} href={`#/library/${k}`} className={k === kind ? 'on' : ''} aria-current={k === kind ? 'page' : undefined}>{l}</a>)}</nav></header>
      {guest && <div className="guest-tools"><button className="btn lit" onClick={() => setAsking(true)}><HandWaving size={18} />Ask for something</button></div>}
      {guest && <ContinueShelf />}
      {guest && <MyAsks />}
      {asking && <AskSheet onClose={() => setAsking(false)} />}
      {guest && me?.expires && <p className="soft guest-until">Shared with you until {new Date(me.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. Pick something and choose how to watch it.</p>}
      {kind === 'movies' || kind === 'tv' || kind === 'anime' ? <Titles key={kind} kind={kind} guest={guest} />
        : kind === 'books' ? <Suspense fallback={<div className="grid"><Bones n={12} /></div>}><Books guest={guest} /></Suspense>
        : <Albums key={kind} kind={kind} shelved empty={<div className="empty"><h3>No {audio} yet</h3><p>Anything you download under {kind === 'music' ? 'Music' : 'Audiobooks'} shows up here, ready to play.</p><a className="btn lit" href={`#/s/${kind}`}>Find some</a></div>} />}
    </div>
  );
}

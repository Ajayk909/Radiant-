import { useMemo, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { fmtBytes, matchTitle } from '../api.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import Card, { Bones } from './Card.jsx';
import Albums from './Albums.jsx';

const TABS = [['movies', 'Movies'], ['tv', 'Shows'], ['music', 'Music'], ['audiobooks', 'Audiobooks']];
const SORT = {
  added: ['Newest first', (a, b) => new Date(b.added) - new Date(a.added)], title: ['A to Z', (a, b) => a.title.localeCompare(b.title)],
  size: ['Largest first', (a, b) => b.size - a.size], year: ['Release year', (a, b) => (b.year || 0) - (a.year || 0)],
};
function Titles({ kind, guest }) {
  const { remove } = useApp(), what = kind === 'tv' ? 'show' : 'movie';
  const { data, error } = useData(`/library/${kind}`), { data: dl } = useData(guest ? null : '/downloads', { every: 8000 });
  const [show, setShow] = useState('all'), [sort, setSort] = useState('added'), [q, setQ] = useState('');
  const rising = useMemo(() => {
    const m = {};
    for (const t of dl || []) { const x = t.progress < 1 && matchTitle(t.name, data || []); if (x) m[x.libId] = Math.max(m[x.libId] || 0, t.progress); }
    return m;
  }, [dl, data]);
  if (error && !data) return <div className="note">{error}</div>;
  if (!data) return <div className="grid"><Bones n={12} /></div>;
  if (!data.length) return guest ? <div className="empty"><h3>No {what}s here yet</h3><p>When the owner adds some, they appear here.</p></div>
    : <div className="empty"><h3>No {what}s yet</h3><p>Ask for a {what} and it will appear here when it arrives.</p><a className="btn lit" href={`#/s/${kind}`}>Find a {what}</a></div>;
  const here = data.filter((x) => x.have).length, total = data.reduce((a, x) => a + x.size, 0), word = q.trim().toLowerCase();
  const list = data.filter((x) => (guest ? x.have : show === 'all' || (show === 'here') === !!x.have) && x.title.toLowerCase().includes(word)).sort(SORT[sort][1]);
  const note = (x) => (x.have ? [kind === 'tv' ? `${x.have} of ${x.total} episodes` : x.year, fmtBytes(x.size)].filter(Boolean).join(', ') : rising[x.libId] != null ? `${Math.round(rising[x.libId] * 100)}% here` : 'Wanted');
  return (
    <>
      <div className="bar-row">
        {!guest && <div className="seg">{[['all', `All ${data.length}`], ['here', `Ready ${here}`], ['wanted', `Wanted ${data.length - here}`]].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>}
        <label className="pick">Sort<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="search"><MagnifyingGlass size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${what}s`} aria-label={`Filter ${what}s`} /></label>
        <span className="soft">{fmtBytes(total)} in all</span>
      </div>
      {list.length ? <div className="grid">{list.map((x) => <Card key={x.libId} item={x} owned={!!x.have} dim={!x.have} note={note(x)} progress={rising[x.libId]} onDelete={x.id && !guest ? remove : undefined} />)}</div>
        : <div className="empty"><h3>Nothing matches</h3><p>Try another group or a shorter word.</p></div>}
    </>
  );
}
export default function Library({ tab, guest = false }) {
  const { me } = useApp();
  // A guest sees only what was shared: anime lives with the shows
  const tabs = guest ? TABS.filter(([k]) => (k === 'tv' ? me?.libraries?.some((l) => l === 'tv' || l === 'anime') : me?.libraries?.includes(k))) : TABS;
  const kind = tabs.some(([k]) => k === tab) ? tab : tabs[0]?.[0] || 'movies', audio = kind === 'music' ? 'music' : 'audiobooks';
  if (guest && !tabs.length) return <div className="page"><div className="empty"><h3>Nothing is shared with you right now</h3><p>Ask the owner to share a library again.</p></div></div>;
  return (
    <div className="page">
      <header className="page-head"><h1>{guest ? `Hi ${me?.name || ''}`.trim() : 'My library'}</h1><nav className="seg" aria-label="Library">{tabs.map(([k, l]) => <a key={k} href={`#/library/${k}`} className={k === kind ? 'on' : ''} aria-current={k === kind ? 'page' : undefined}>{l}</a>)}</nav></header>
      {guest && me?.expires && <p className="soft guest-until">Shared with you until {new Date(me.expires).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. Pick something and choose how to watch it.</p>}
      {kind === 'movies' || kind === 'tv' ? <Titles key={kind} kind={kind} guest={guest} />
        : <Albums key={kind} kind={kind} empty={<div className="empty"><h3>No {audio} yet</h3><p>Anything you download under {kind === 'music' ? 'Music' : 'Audiobooks'} shows up here, ready to play.</p><a className="btn lit" href={`#/s/${kind}`}>Find some</a></div>} />}
    </div>
  );
}

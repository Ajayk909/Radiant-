import { useEffect, useMemo, useState } from 'react';
import { api, matchTitle } from '../api.js';
import { useApp } from '../App.jsx';
import { transition } from '../lib/vt.js';
import Poster, { LitGrid, SkeletonGrid } from './Poster.jsx';

// Your shelf. What you own is lit; what's still on its way is dark and brightens as it downloads.
export default function Library() {
  const { torrents, setArt } = useApp();
  const [kind, setKind] = useState('movies'), [show, setShow] = useState('all'), [d, setD] = useState({ kind: null, items: [], error: null });
  useEffect(() => {
    let live = true;
    api(`/library/${kind}`).then((items) => live && setD({ kind, items, error: null })).catch((e) => live && setD({ kind, items: [], error: e.message }));
    return () => { live = false; };
  }, [kind]);
  useEffect(() => { setArt(d.items.find((x) => x.have)?.poster || null); }, [d.items, setArt]);
  const rising = useMemo(() => {
    const m = {};
    for (const t of torrents) { const x = t.progress < 1 && matchTitle(t.name, d.items); if (x) m[x.id] = Math.max(m[x.id] || 0, t.progress); }
    return m;
  }, [torrents, d.items]);
  const owned = d.items.filter((x) => x.have).length, loading = d.kind !== kind, what = kind === 'tv' ? 'show' : 'movie';
  const list = d.items.filter((x) => show === 'all' || (show === 'here') === !!x.have);
  const note = (x) => (x.have ? (kind === 'tv' ? `${x.have} of ${x.total} episodes` : String(x.year || '')) : rising[x.id] != null ? `${Math.round(rising[x.id] * 100)}% here` : 'Wanted');
  return (
    <div className="page page-pad">
      <header className="lib-head">
        <h1>Library</h1>
        <div className="seg">{[['movies', 'Movies'], ['tv', 'Shows']].map(([k, l]) => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        {!loading && d.items.length > 0 && <div className="seg">{[['all', `All ${d.items.length}`], ['here', `Ready ${owned}`], ['wanted', `Wanted ${d.items.length - owned}`]].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => transition('fade', () => setShow(k))}>{l}</button>)}</div>}
      </header>
      {loading ? <SkeletonGrid /> : d.error ? <div className="note">{d.error}</div>
        : !list.length ? <div className="empty"><h3>{d.items.length ? 'Nothing in this group' : 'An empty shelf'}</h3><p>{d.items.length ? 'Choose another group above.' : `Ask for a ${what} and it will appear here.`}</p>{!d.items.length && <a className="btn lit" href={`#/s/${kind}`}>Find a {what}</a>}</div>
        : <LitGrid className="grid shelf">{list.map((x, i) => <Poster key={x.id} i={i} item={{ ...x, status: x.have ? 5 : null }} unlit={!x.have} lit={rising[x.id] || 0} note={note(x)} />)}</LitGrid>}
    </div>
  );
}

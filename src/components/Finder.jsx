import { useEffect, useRef, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { api, tmdb } from '../api.js';
import { PRIMARY, STREAMS } from '../data.js';
import { STREAM_ICON } from './Nav.jsx';
import { useApp } from '../App.jsx';
import { useDebounced } from './Stream.jsx';
import { useDialog } from './Sheet.jsx';

const PAGES = [...STREAMS.map((s) => ({ name: s.name, href: `#/s/${s.id}` })), { name: 'Downloads', href: '#/downloads' }, { name: 'My library', href: '#/library' }, { name: 'Apps and services', href: '#/services' }, { name: 'Indexers', href: '#/indexers' }, { name: 'Phone notifications', href: '#/settings/alerts' }, { name: 'Settings', href: '#/settings' }];
export default function Finder({ onClose }) {
  const { open } = useApp(), box = useDialog(onClose);
  const [q, setQ] = useState(''), [r, setR] = useState({ q: '', items: [] }), [at, setAt] = useState(0);
  const dq = useDebounced(q.trim(), 280), rows = useRef([]);
  useEffect(() => {
    let live = true;
    if (dq.length > 1) api(`/search?q=${encodeURIComponent(dq)}`).then((xs) => live && setR({ q: dq, items: xs.filter((x) => x.poster).slice(0, 7) })).catch(() => live && setR({ q: dq, items: [] }));
    else setR({ q: dq, items: [] });
    return () => { live = false; };
  }, [dq]);
  useEffect(() => setAt(0), [q, r]);
  const pages = PAGES.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  // A typed name can also go straight to a stream's own search, so music, anime and games aren't only found as movies
  const word = q.trim(), within = word.length > 1 ? PRIMARY.filter((s) => s.id !== 'movies').map((s) => ({ p: { name: s.name, href: `#/s/${s.id}/find=${encodeURIComponent(word)}`, find: true, id: s.id } })) : [];
  const all = [...r.items.map((x) => ({ x })), ...within, ...pages.map((p) => ({ p }))];
  const go = (a, el) => { if (!a) return; if (a.p) { onClose(); location.hash = a.p.href.slice(1); } else open(a.x, el?.querySelector('img')); };
  const key = (e) => {
    if (e.key === 'Enter') go(all[at], rows.current[at]);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!all.length) return;
      const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      setAt(n); rows.current[n]?.scrollIntoView({ block: 'nearest' });
    }
  };
  return (
    <div className="finder" onPointerDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label="Search">
      <div className="finder-box glass" onKeyDown={key} ref={box} tabIndex={-1}>
        <label className="finder-in"><MagnifyingGlass size={24} /><input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Movies, shows, music, anime, games or a page" aria-label="Search everything" role="combobox" aria-expanded="true" aria-controls="finder-list" aria-activedescendant={all.length ? `f-${at}` : undefined} /></label>
        <div className="finder-list" id="finder-list" role="listbox">
          {all.map((a, i) => (
            <button key={a.p ? a.p.href : `${a.x.type}${a.x.id}`} id={`f-${i}`} ref={(el) => { rows.current[i] = el; }} role="option" aria-selected={i === at} tabIndex={-1} className={`${i === at ? 'on' : ''} ${a.p ? 'page-row' : ''}`} onPointerMove={() => at !== i && setAt(i)} onClick={(e) => go(a, e.currentTarget)}>
              {a.x ? <><img src={tmdb(a.x.poster, 'w92')} alt="" /><span><b>{a.x.title}</b><small>{a.x.type === 'tv' ? 'Show' : 'Movie'}{a.x.year ? `, ${a.x.year}` : ''}</small></span></>
                : a.p.find ? (() => { const I = STREAM_ICON[a.p.id]; return <span className="find-in"><I size={18} weight="duotone" />Find &ldquo;{word}&rdquo; in {a.p.name}</span>; })()
                : <span>Go to {a.p.name}</span>}
            </button>
          ))}
          {q.trim().length > 1 && r.q === q.trim() && !all.length && <p className="finder-none">No titles match that.</p>}
        </div>
      </div>
    </div>
  );
}

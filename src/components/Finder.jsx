import { useEffect, useRef, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { api, tmdb } from '../api.js';
import { STREAMS } from '../data.js';
import { useApp } from '../App.jsx';
import { useDebounced } from './Stream.jsx';

const PAGES = [...STREAMS.map((s) => ({ name: s.name, href: `#/s/${s.id}` })), { name: 'Downloads', href: '#/downloads' }, { name: 'Library', href: '#/library' }, { name: 'Services', href: '#/services' }, { name: 'Settings', href: '#/settings' }];
export default function Finder({ onClose }) {
  const { open } = useApp();
  const [q, setQ] = useState(''), [r, setR] = useState({ q: '', items: [] }), [at, setAt] = useState(0);
  const dq = useDebounced(q.trim(), 280), rows = useRef([]), back = useRef(document.activeElement);
  useEffect(() => {
    let live = true;
    if (dq.length > 1) api(`/search?q=${encodeURIComponent(dq)}`).then((xs) => live && setR({ q: dq, items: xs.filter((x) => x.poster).slice(0, 7) })).catch(() => live && setR({ q: dq, items: [] }));
    else setR({ q: dq, items: [] });
    return () => { live = false; };
  }, [dq]);
  useEffect(() => { const b = back.current; return () => { setTimeout(() => b?.isConnected && !document.querySelector('.detail') && b.focus({ preventScroll: true }), 0); }; }, []);
  useEffect(() => setAt(0), [q, r]);
  const pages = PAGES.filter((p) => !q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const all = [...r.items.map((x) => ({ x })), ...pages.map((p) => ({ p }))];
  const go = (a, el) => { if (!a) return; if (a.p) { onClose(); location.hash = a.p.href.slice(1); } else open(a.x, el?.querySelector('img')); };
  const key = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'Tab') e.preventDefault();
    else if (e.key === 'Enter') go(all[at], rows.current[at]);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!all.length) return;
      const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
      setAt(n); rows.current[n]?.scrollIntoView({ block: 'nearest' });
    }
  };
  return (
    <div className="finder" onPointerDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label="Search">
      <div className="finder-box glass" onKeyDown={key}>
        <label className="finder-in"><MagnifyingGlass size={24} /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a movie, a show or a page" aria-label="Find a movie, a show or a page" role="combobox" aria-expanded="true" aria-controls="finder-list" aria-activedescendant={all.length ? `f-${at}` : undefined} /></label>
        <div className="finder-list" id="finder-list" role="listbox">
          {all.map((a, i) => (
            <button key={a.p ? a.p.href : `${a.x.type}${a.x.id}`} id={`f-${i}`} ref={(el) => { rows.current[i] = el; }} role="option" aria-selected={i === at} tabIndex={-1} className={`${i === at ? 'on' : ''} ${a.p ? 'page-row' : ''}`} onPointerMove={() => at !== i && setAt(i)} onClick={(e) => go(a, e.currentTarget)}>
              {a.x ? <><img src={tmdb(a.x.poster, 'w92')} alt="" /><span><b>{a.x.title}</b><small>{a.x.type === 'tv' ? 'Show' : 'Movie'}{a.x.year ? `, ${a.x.year}` : ''}</small></span></> : <span>Go to {a.p.name}</span>}
            </button>
          ))}
          {q.trim().length > 1 && r.q === q.trim() && !all.length && <p className="finder-none">No titles match that.</p>}
        </div>
      </div>
    </div>
  );
}

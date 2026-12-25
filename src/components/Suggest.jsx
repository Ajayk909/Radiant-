import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useDebounced } from './Stream.jsx';

// Type-ahead under a search box: likely titles from public catalogs while you type. Arrow keys move, Enter picks.
export default function Suggest({ kind, q, onPick, children }) {
  const dq = useDebounced(q.trim(), 220), [list, setList] = useState([]), [at, setAt] = useState(-1), [open, setOpen] = useState(false);
  const picked = useRef('');
  useEffect(() => {
    let live = true;
    if (dq.length < 2 || dq === picked.current) { setList([]); return undefined; }
    api(`/suggest?kind=${kind}&q=${encodeURIComponent(dq)}`).then((xs) => { if (live) { setList(Array.isArray(xs) ? xs : []); setAt(-1); } }).catch(() => live && setList([]));
    return () => { live = false; };
  }, [dq, kind]);
  const pick = (x) => { picked.current = x.query; setOpen(false); setList([]); onPick(x.query); };
  const key = (e) => {
    if (!list.length || !open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => (a + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length); }
    else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); pick(list[at]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
  };
  return (
    <div className="suggest" onKeyDown={key} onFocus={() => setOpen(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setTimeout(() => setOpen(false), 120); }}>
      {children}
      {open && list.length > 0 && (
        <ul className="suggest-list glass" role="listbox">
          {list.map((x, i) => (
            <li key={`${x.name}${i}`} role="option" aria-selected={i === at}>
              <button type="button" className={i === at ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(x)}>
                <span className={`suggest-art ${x.round ? 'round' : ''}`}>{x.art && <img src={x.art} alt="" loading="lazy" />}</span>
                <span className="suggest-text"><b>{x.name}</b>{x.sub && <small>{x.sub}</small>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

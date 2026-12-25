// Shared parts of the library pages: the Shelves / All switch, shelf titles that open a group, and grouping.
import { useState } from 'react';
import { CaretRight, GridFour, Rows } from '@phosphor-icons/react';

const VIEW_KEY = 'radiant.libview';
export function useView() {
  const [v, setV] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'shelves'; } catch { return 'shelves'; } });
  return [v, (x) => { setV(x); try { localStorage.setItem(VIEW_KEY, x); } catch { /* private mode */ } }];
}
export function ViewSwitch({ view, setView }) {
  return (
    <div className="seg view-switch" role="group" aria-label="View">
      <button className={view === 'shelves' ? 'on' : ''} aria-pressed={view === 'shelves'} onClick={() => setView('shelves')}><Rows size={16} weight="bold" />Shelves</button>
      <button className={view === 'grid' ? 'on' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')}><GridFour size={16} weight="bold" />All</button>
    </div>
  );
}
// A shelf title that opens everything in that group
export const More = ({ label, n, onClick }) => <button className="shelf-more" onClick={onClick}>{label}<small>{n}</small><CaretRight size={15} weight="bold" /></button>;

// Groups that have at least `min` titles, biggest first; the small ones are listed together
export function groupBy(items, keysOf, min = 2) {
  const m = new Map();
  for (const x of items) for (const k of keysOf(x) || []) { if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  const all = [...m].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  return { big: all.filter(([, xs]) => xs.length >= min), small: all.filter(([, xs]) => xs.length < min) };
}


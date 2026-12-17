import { useEffect, useState } from 'react';
import { House, FilmSlate, Television, MusicNotes, Headphones, BookOpen, DownloadSimple, Stack, MagnifyingGlass, GearSix } from '@phosphor-icons/react';
import { STREAMS } from '../data.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { Logo } from './Brand.jsx';

export const STREAM_ICON = { movies: FilmSlate, tv: Television, music: MusicNotes, audiobooks: Headphones, books: BookOpen };

// How far along everything is, as a ring around the Downloads icon.
function Ring() {
  const { data = [] } = useData('/downloads', { every: 6000 });
  const on = data.filter((t) => t.progress < 1 && t.dlspeed > 0);
  if (!on.length) return null;
  const all = on.reduce((a, t) => a + t.size, 0), v = on.reduce((a, t) => a + t.size * t.progress, 0) / all;
  return <svg className="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" /><circle cx="22" cy="22" r="20" pathLength="100" style={{ strokeDasharray: `${v * 100} 100` }} /></svg>;
}

const TABS = [['home', 'Home', House, '#/'], ['library', 'Library', Stack, '#/library'], ['find', 'Search', MagnifyingGlass], ['downloads', 'Downloads', DownloadSimple, '#/downloads'], ['settings', 'Settings', GearSix, '#/settings']];
export default function Nav({ route }) {
  const { find, update } = useApp();
  const [down, setDown] = useState(false);
  useEffect(() => { // the bar turns to glass once content slides under it
    const f = () => setDown(scrollY > 12); f();
    addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f);
  }, []);
  const cur = route.view === 'stream' ? `s-${route.id}` : route.view;
  const is = (k) => (cur === k ? { className: 'on', 'aria-current': 'page' } : {});
  return (
    <>
      <header className={`bar ${down ? 'down' : ''}`}>
        <a href="#/" className="brand" aria-label="Radiant, home"><Logo size={38} /><b>Radiant</b></a>
        <nav aria-label="Main" className="links">
          <a href="#/" {...is('home')}>Home</a>
          {STREAMS.map((s) => <a key={s.id} href={`#/s/${s.id}`} {...is(`s-${s.id}`)}>{s.name}</a>)}
          <a href="#/library" {...is('library')}>My library</a>
        </nav>
        <div className="tools">
          <button className="find" onClick={find}><MagnifyingGlass size={18} /><span>Search</span><kbd>Ctrl K</kbd></button>
          <a href="#/downloads" className={`tool ${cur === 'downloads' ? 'on' : ''}`} aria-label="Downloads" title="Downloads"><Ring /><DownloadSimple size={21} /></a>
          <a href="#/settings" className={`tool ${cur === 'settings' || cur === 'services' ? 'on' : ''}`} aria-label={update?.available ? 'Settings, update ready' : 'Settings'} title="Settings"><GearSix size={21} />{update?.available && <i className="dot" />}</a>
        </div>
      </header>
      <nav className="tabs glass" aria-label="Main">
        {TABS.map(([k, l, I, h]) => (h
          ? <a key={k} href={h} {...is(k)}><I size={23} weight={cur === k ? 'fill' : 'regular'} /><span>{l}</span>{k === 'settings' && update?.available && <i className="dot" />}</a>
          : <button key={k} onClick={find}><I size={23} /><span>{l}</span></button>))}
      </nav>
    </>
  );
}

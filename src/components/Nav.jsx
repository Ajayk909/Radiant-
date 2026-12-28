import { useEffect, useRef, useState } from 'react';
import { House, FilmSlate, Television, MusicNotes, Headphones, BookOpen, DownloadSimple, Stack, MagnifyingGlass, GearSix, FlowerLotus, GameController, CaretDown, SignOut, AppWindow, X, MonitorPlay } from '@phosphor-icons/react';
import { STREAMS } from '../data.js';
import { PRIMARY, SECONDARY } from '../data.js';
import { useApp } from '../App.jsx';
import { useData } from '../lib/data.js';
import { Logo } from './Brand.jsx';
import { iosDevice, useInstall } from '../lib/install.js';

export const STREAM_ICON = { movies: FilmSlate, tv: Television, music: MusicNotes, anime: FlowerLotus, games: GameController, audiobooks: Headphones, books: BookOpen };

// Shows, Audiobooks and Books sit one step back, in a small menu
function More({ cur }) {
  const [open, setOpen] = useState(false), box = useRef(null), here = SECONDARY.find((x) => cur === `s-${x.id}`);
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => !box.current?.contains(e.target) && setOpen(false), esc = (e) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [open]);
  useEffect(() => setOpen(false), [cur]);
  return (
    <span className="more-nav" ref={box}>
      <button className={here ? 'on' : ''} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>{here ? here.name : 'More'}<CaretDown size={13} weight="bold" /></button>
      {open && <span className="more-menu glass" role="menu">{SECONDARY.map((x) => { const I = STREAM_ICON[x.id]; return <a key={x.id} role="menuitem" href={`#/s/${x.id}`} aria-current={cur === `s-${x.id}` ? 'page' : undefined}><I size={19} weight="duotone" />{x.name}</a>; })}</span>}
    </span>
  );
}

// How far along everything is, as a ring around the Downloads icon.
function Ring() {
  const { guest } = useApp();
  const { data = [] } = useData('/downloads', { every: 6000 });
  const { data: saves } = useData(guest ? null : '/torbox/jobs', { every: 6000 });
  const on = data.filter((t) => t.progress < 1 && t.dlspeed > 0)
    .concat((Array.isArray(saves) ? saves : []).filter((j) => j.state === 'saving' && j.total).map((j) => ({ size: j.total, progress: j.got / j.total })));
  if (!on.length) return null;
  const all = on.reduce((a, t) => a + t.size, 0), v = on.reduce((a, t) => a + t.size * t.progress, 0) / all;
  return <svg className="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" /><circle cx="22" cy="22" r="20" pathLength="100" style={{ strokeDasharray: `${v * 100} 100` }} /></svg>;
}

const TABS = [['home', 'Home', House, '#/'], ['library', 'Library', Stack, '#/library'], ['find', 'Search', MagnifyingGlass], ['downloads', 'Downloads', DownloadSimple, '#/downloads'], ['settings', 'Settings', GearSix, '#/settings']];
// "Install app": Radiant on their home screen or desktop, like any other app
function InstallButton({ tab = false }) {
  const { say } = useApp(), app = useInstall(), [steps, setSteps] = useState(false);
  if (!app.can) return null;
  const go = async () => {
    const r = await app.install();
    if (r === 'steps') setSteps(true);
    else if (r === 'done') say('ok', 'Radiant is installed. Open it from your home screen or apps.');
  };
  return (
    <>
      {tab ? <button onClick={go}><AppWindow size={23} /><span>Install</span></button>
        : <button className="btn tile small" onClick={go}><AppWindow size={17} />Install app</button>}
      {steps && (
        <div className="install-steps glass" role="dialog" aria-label="Install Radiant">
          <button className="btn quiet small install-x" aria-label="Close" onClick={() => setSteps(false)}><X size={16} weight="bold" /></button>
          <b>Put Radiant on your home screen</b>
          {iosDevice ? (
            <ol><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow).</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>
          ) : (
            <ol><li>Open your browser&rsquo;s menu (&#8942; or &#8943;).</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>
          )}
          <small className="soft">Radiant then opens full screen like any app. Keep Tailscale on to use it away from home.</small>
        </div>
      )}
    </>
  );
}

// What a guest sees: the same catalogue (home, movies, shows, anime), their library and search. No downloads,
// apps or settings exist for them (the server refuses those too).
const GUEST_LINKS = [['', 'Home', House], ['s/movies', 'Movies', FilmSlate], ['s/tv', 'Shows', Television], ['s/anime', 'Anime', FlowerLotus], ['library', 'Library', Stack], ['tv', 'TV', MonitorPlay]];
function GuestNav({ route }) {
  const { me, signOut, find } = useApp();
  const cur = route.view === 'home' ? '' : route.view === 'stream' ? `s/${route.id}` : route.view === 'library' ? 'library' : route.view === 'tv' ? 'tv' : '';
  const is = (k) => (cur === k ? { className: 'on', 'aria-current': 'page' } : {});
  return (
    <>
      <header className="bar guest-bar">
        <a href="#/" className="brand" aria-label="Radiant, home"><Logo size={38} /><b>Radiant</b></a>
        <nav aria-label="Main" className="links">{GUEST_LINKS.map(([k, l]) => <a key={k} href={`#/${k}`} {...is(k)}>{l}</a>)}</nav>
        <div className="tools"><button className="btn round quiet" onClick={() => find?.()} aria-label="Search"><MagnifyingGlass size={19} /></button><InstallButton /><span className="guest-who">{me?.name}</span><button className="btn tile small" onClick={signOut}><SignOut size={17} />Sign out</button></div>
      </header>
      <nav className="tabs glass guest-tabs" aria-label="Main">
        {GUEST_LINKS.filter(([k]) => k !== 's/anime').map(([k, l, I]) => <a key={k} href={`#/${k}`} {...is(k)}><I size={23} weight={cur === k ? 'fill' : 'regular'} /><span>{l}</span></a>)}
        <button onClick={() => find?.()}><MagnifyingGlass size={23} /><span>Search</span></button>
      </nav>
    </>
  );
}

export default function Nav({ route, guest = false }) {
  if (guest) return <GuestNav route={route} />;
  return <OwnerNav route={route} />;
}
function OwnerNav({ route }) {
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
      <Rail cur={cur} />
      <TopTools cur={cur} />
      <header className={`bar ${down ? 'down' : ''}`}>
        <a href="#/" className="brand" aria-label="Radiant, home"><Logo size={38} /><b>Radiant</b></a>
        <nav aria-label="Main" className="links">
          <a href="#/" {...is('home')}>Home</a>
          {PRIMARY.map((s) => <a key={s.id} href={`#/s/${s.id}`} {...is(`s-${s.id}`)}>{s.name}</a>)}
          <a href="#/library" {...is('library')}>My library</a>
          <More cur={cur} />
        </nav>
        <div className="tools">
          <button className="find" onClick={find}><MagnifyingGlass size={18} /><span>Search</span><kbd>Ctrl K</kbd></button>
          <a href="#/downloads" className={`tool ${cur === 'downloads' ? 'on' : ''}`} aria-label="Downloads" title="Downloads"><Ring /><DownloadSimple size={21} /></a>
          <a href="#/settings" className={`tool ${['settings', 'services', 'indexers', 'shared', 'setup'].includes(cur) ? 'on' : ''}`} aria-label={update?.available ? 'Settings, update ready' : 'Settings'} title="Settings"><GearSix size={21} />{update?.available && <i className="dot" />}</a>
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

// Neon Plum and Noir: a slim bar of icons down the left, with a label on hover
const RAIL = [['home', 'Home', House, '#/'], ...['movies', 'tv', 'anime', 'music', 'games', 'audiobooks', 'books'].map((id) => [`s-${id}`, STREAMS.find((x) => x.id === id).name, STREAM_ICON[id], `#/s/${id}`]),
  ['library', 'My library', Stack, '#/library'], ['downloads', 'Downloads', DownloadSimple, '#/downloads']];
function Rail({ cur }) {
  const { update } = useApp(), set = ['settings', 'services', 'indexers', 'shared', 'setup'].includes(cur);
  return (
    <nav className="rail" aria-label="Main">
      <a href="#/" className="rail-logo" aria-label="Radiant, home"><Logo size={40} /></a>
      <div className="rail-list">
        {RAIL.map(([k, l, I, h]) => (
          <a key={k} href={h} className={`rail-btn ${cur === k ? 'on' : ''}`} aria-current={cur === k ? 'page' : undefined} aria-label={l}>
            {k === 'downloads' && <Ring />}<I size={22} weight={cur === k ? 'fill' : 'regular'} /><span className="rail-tip" aria-hidden="true">{l}</span>
          </a>))}
      </div>
      <a href="#/settings" className={`rail-btn ${set ? 'on' : ''}`} aria-current={set ? 'page' : undefined} aria-label={update?.available ? 'Settings, update ready' : 'Settings'}>
        <GearSix size={22} weight={set ? 'fill' : 'regular'} />{update?.available && <i className="dot" />}<span className="rail-tip" aria-hidden="true">Settings</span>
      </a>
    </nav>
  );
}

// The search pill and what's downloading, floating at the top right
// Pages with a search of their own (each stream, My library) don't get a second one; Ctrl K still searches everything there
function TopTools({ cur }) {
  const { find } = useApp(), own = cur.startsWith('s-') || cur === 'library';
  const { data = [] } = useData('/downloads', { every: 6000 });
  const on = data.filter((t) => t.progress < 1 && t.dlspeed > 0);
  const all = on.reduce((a, t) => a + t.size, 0), pct = all ? Math.round((on.reduce((a, t) => a + t.size * t.progress, 0) / all) * 100) : 0;
  return (
    <div className="top-tools">
      {!own && <button className="top-find" onClick={find}><MagnifyingGlass size={19} /><span>Search movies, shows, anime, music, games</span><kbd>Ctrl K</kbd></button>}
      {on.length > 0 && (
        <a className="top-dl" href="#/downloads" aria-label={`${on.length} downloading, ${pct}%`}>
          <span className="top-dl-ring" style={{ '--p': `${pct}%` }}><i /></span>{on.length} downloading · {pct}%
        </a>
      )}
    </div>
  );
}

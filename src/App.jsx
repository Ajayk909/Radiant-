import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { streamById } from './data.js';
import { closeTo, openFrom, transition } from './lib/vt.js';
import { stale, useData } from './lib/data.js';
import { isAudio, pc, pcPlayers, remember, webApp } from './lib/play.js';
import { getPrefs } from './lib/prefs.js';
import { playFiles, toggle, useAudio } from './lib/audio.js';
import Ident, { openingMode } from './components/Ident.jsx';
import Nav from './components/Nav.jsx';
import Home from './components/Home.jsx';
import Login from './components/Login.jsx';
import Toast from './components/Toast.jsx';
import MiniPlayer from './components/MiniPlayer.jsx';
import { UpdateNotice, Updating } from './components/Update.jsx';

// Pages and panels you may not open are downloaded when you do (and quietly in advance once the app is idle).
const pages = {
  Stream: () => import('./components/Stream.jsx'), Downloads: () => import('./components/Downloads.jsx'), Library: () => import('./components/Library.jsx'),
  Services: () => import('./components/Services.jsx'), Settings: () => import('./components/Settings.jsx'), Detail: () => import('./components/Detail.jsx'),
  Finder: () => import('./components/Finder.jsx'), NowPlaying: () => import('./components/NowPlaying.jsx'), PlaySheet: () => import('./components/PlaySheet.jsx'),
  DeleteSheet: () => import('./components/DeleteSheet.jsx'), Cinema: () => import('./components/Cinema.jsx'),
};
const { Stream, Downloads, Library, Services, Settings, Detail, Finder, NowPlaying, PlaySheet, DeleteSheet, Cinema } = Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, lazy(f)]));
const ahead = () => { for (const f of Object.values(pages)) f().catch(() => {}); };

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);
const parse = () => {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 's' && streamById(b)) return { view: 'stream', id: b, mood: c || null };
  if (['downloads', 'library', 'services', 'settings'].includes(a)) return { view: a, tab: b || null };
  return { view: 'home' };
};
const keyOf = (r) => (r.view === 'stream' ? `s-${r.id}` : r.view);

export default function App() {
  const [opening, setOpening] = useState(openingMode);
  const [auth, setAuth] = useState(null), [route, setRoute] = useState(parse), [toast, setToast] = useState(null);
  const [detail, setDetail] = useState(null), [finder, setFinder] = useState(false), [updating, setUpdating] = useState(false);
  const [choose, setChoose] = useState(null), [doomed, setDoomed] = useState(null), [film, setFilm] = useState(null);
  const playerOpen = useAudio((s) => s.open && s.i >= 0);
  const { data: update } = useData(auth ? '/update' : null, { maxAge: 60000, every: 30 * 60 * 1000 });
  const timer = useRef(), now = useRef(route); now.current = route;

  useEffect(() => {
    const go = () => {
      const next = parse();
      const move = () => { setDetail(null); setFinder(false); setRoute(next); scrollTo({ top: 0, behavior: 'instant' }); };
      if (keyOf(next) === keyOf(now.current)) { setDetail(null); setFinder(false); setRoute(next); } else transition('page', move);
    };
    const out = () => setAuth(false);
    addEventListener('hashchange', go); addEventListener('radiant:signedout', out);
    api('/session').then((s) => setAuth(s.authed)).catch(() => setAuth(false));
    return () => { removeEventListener('hashchange', go); removeEventListener('radiant:signedout', out); };
  }, []);
  useEffect(() => {
    if (!auth) return undefined;
    const t = setTimeout(() => (window.requestIdleCallback || setTimeout)(ahead), 1800);
    return () => clearTimeout(t);
  }, [auth]);
  useEffect(() => {
    const k = (e) => {
      if (!auth) return;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFinder((f) => !f); }
      else if (e.key === '/' && !typing && !e.ctrlKey) { e.preventDefault(); setFinder(true); }
      else if (e.key === ' ' && !typing && !/^(BUTTON|A|VIDEO)$/.test(e.target.tagName) && document.querySelector('.mini, .np')) { e.preventDefault(); toggle(); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [auth]);

  const locked = !!(detail || finder || updating || choose || doomed || film || playerOpen);

  const say = useCallback((kind, msg) => { clearTimeout(timer.current); setToast({ kind, msg, id: Date.now() }); timer.current = setTimeout(() => setToast(null), 4600); }, []);
  const open = useCallback((item, el) => openFrom(el, () => { setFinder(false); setDetail(item); }), []);
  const close = useCallback(() => closeTo(() => setDetail(null)), []);

  // Starts one file in one player. `what` is the title it belongs to.
  const launch = useCallback(async (player, file, what) => {
    try {
      if (player === 'radiant') { if (isAudio(file.file)) playFiles([file], what.title); else setFilm({ file, what }); }
      else if (player === 'plex') window.open(webApp(32400, '/web'), '_blank', 'noopener');
      else if (player === 'jellyfin') window.open(webApp(8096), '_blank', 'noopener');
      else { const name = await pc.play(player, file.file); say('ok', `Opening ${what.title} in ${name}.`); }
      remember(what); return true;
    } catch (e) { say('err', e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); return false; }
  }, [say]);
  // Play: straight into your usual player when there's one file and you've picked one; otherwise ask.
  const play = useCallback(async (what, { ask = false } = {}) => {
    const usual = getPrefs().player;
    if (!ask && usual) {
      try {
        const files = what.file ? [what.file] : await api(`/files?${what.hash ? `hash=${what.hash}` : `type=${what.type}&id=${what.id}`}`);
        const ready = ['radiant', 'plex', 'jellyfin'].includes(usual) || (await pcPlayers()).some((p) => p.id === usual);
        if (files.length === 1 && ready) { launch(usual, files[0], what); return; }
      } catch (e) { say('err', e.message); return; }
    }
    setChoose(what);
  }, [launch, say]);
  const removed = useCallback((what, done) => {
    setDoomed(null); setDetail(null); stale('/downloads', '/library', '/disk', '/storage', '/audio', '/trending', '/discover', '/details', '/files');
    say('ok', `${done.title} was deleted.`);
  }, [say]);

  const value = useMemo(() => ({
    say, open, close, play, launch, update, remove: setDoomed, find: () => setFinder(true), replay: () => setOpening('full'), startUpdate: () => setUpdating(true),
    signOut: async () => { await api('/logout', { method: 'POST' }).catch(() => {}); setAuth(false); },
  }), [say, open, close, play, launch, update]);

  return (
    <Ctx.Provider value={value}>
      <div className="backdrop" aria-hidden="true" />
      {auth === false && opening === 'off' && <Login onIn={() => setAuth(true)} />}
      {auth && (
        <div className={`app ${opening !== 'off' ? 'waiting' : ''}`} inert={locked ? '' : undefined}>
          <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main').focus(); }}>Skip to content</a>
          <Nav route={route} />
          <main key={keyOf(route)} id="main" tabIndex={-1} className="view">
            <Suspense fallback={<div className="page wait" />}>
              {route.view === 'home' && <Home />}
              {route.view === 'stream' && <Stream id={route.id} mood={route.mood} />}
              {route.view === 'downloads' && <Downloads />}
              {route.view === 'library' && <Library tab={route.tab} />}
              {route.view === 'services' && <Services />}
              {route.view === 'settings' && <Settings tab={route.tab} />}
            </Suspense>
          </main>
          <MiniPlayer />
        </div>
      )}
      {auth && opening === 'off' && !locked && <UpdateNotice />}
      <Suspense fallback={null}>
        {detail && <Detail key={`${detail.type}${detail.id}`} item={detail} />}
        {finder && <Finder onClose={() => setFinder(false)} />}
        {auth && playerOpen && <NowPlaying />}
        {choose && <PlaySheet what={choose} onClose={() => setChoose(null)} />}
        {doomed && <DeleteSheet what={doomed} onClose={() => setDoomed(null)} onDone={(d) => removed(doomed, d)} />}
        {film && <Cinema {...film} onClose={() => setFilm(null)} onOther={() => { setFilm(null); setChoose(film.what); }} />}
      </Suspense>
      {updating && <Updating from={update?.version} onClose={() => setUpdating(false)} />}
      <Toast t={toast} />
      {opening !== 'off' && <Ident mode={opening} onDone={() => setOpening('off')} />}
    </Ctx.Provider>
  );
}

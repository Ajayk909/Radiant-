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
import Login, { Join } from './components/Login.jsx';
import Toast from './components/Toast.jsx';
import MiniPlayer from './components/MiniPlayer.jsx';
import { UpdateNotice, Updating } from './components/Update.jsx';

// Pages and panels you may not open are downloaded when you do (and quietly in advance once the app is idle).
const pages = {
  Stream: () => import('./components/Stream.jsx'), Downloads: () => import('./components/Downloads.jsx'), Library: () => import('./components/Library.jsx'),
  Services: () => import('./components/Services.jsx'), Settings: () => import('./components/Settings.jsx'), Detail: () => import('./components/Detail.jsx'),
  Finder: () => import('./components/Finder.jsx'), NowPlaying: () => import('./components/NowPlaying.jsx'), PlaySheet: () => import('./components/PlaySheet.jsx'),
  DeleteSheet: () => import('./components/DeleteSheet.jsx'), Cinema: () => import('./components/Cinema.jsx'), Indexers: () => import('./components/Indexers.jsx'),
  Shared: () => import('./components/Shared.jsx'), Setup: () => import('./components/Setup.jsx'), Picker: () => import('./components/Picker.jsx'),
  TvApp: () => import('./components/TvApp.jsx'),
};
const { Stream, Downloads, Library, Services, Settings, Detail, Finder, NowPlaying, PlaySheet, DeleteSheet, Cinema, Indexers, Shared, Setup, Picker, TvApp } = Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, lazy(f)]));
const ahead = () => { for (const f of Object.values(pages)) f().catch(() => {}); };

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);
const parse = () => {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 's' && streamById(b)) return { view: 'stream', id: b, mood: c || null };
  if (['downloads', 'library', 'services', 'settings', 'indexers', 'shared', 'setup', 'tv'].includes(a)) return { view: a, tab: b || null };
  if (a === 'join' && b) return { view: 'join', code: b };
  return { view: 'home' };
};
const keyOf = (r) => (r.view === 'stream' ? `s-${r.id}` : r.view);

export default function App() {
  const [opening, setOpening] = useState(openingMode);
  const [auth, setAuth] = useState(null), [me, setMe] = useState(null), [pick, setPick] = useState(null), [route, setRoute] = useState(parse), [toast, setToast] = useState(null);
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
    api('/session').then((s) => { setMe(s); setAuth(s.authed); if (s.authed && s.role === 'admin' && s.setup && !location.hash.startsWith('#/setup')) location.hash = '#/setup'; }).catch(() => setAuth(false));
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

  const locked = !!(detail || finder || updating || choose || doomed || film || playerOpen || pick);
  const guest = me?.role === 'guest';
  const signedIn = () => api('/session').then((s) => { setMe(s); setAuth(s.authed); if (s.role === 'guest' && !/^#\/(library|tv|s\/(movies|tv|anime)|$)/.test(location.hash)) location.hash = '#/'; }).catch(() => setAuth(true));

  const say = useCallback((kind, msg) => { clearTimeout(timer.current); setToast({ kind, msg, id: Date.now() }); timer.current = setTimeout(() => setToast(null), 4600); }, []);
  // Everyone opens the same title page; for guests it shows only what they may do (watch, TorBox when allowed)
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
    if (!ask && usual === 'vlc-link') { setChoose({ ...what, vlc: true }); return; }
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
    setDoomed(null); setDetail(null); stale('/downloads', '/library', '/disk', '/storage', '/audio', '/books', '/trending', '/discover', '/details', '/files');
    say('ok', `${done.title} was deleted.`);
  }, [say]);

  const value = useMemo(() => ({
    say, open, close, play, launch, update, remove: setDoomed, find: () => setFinder(true), replay: () => setOpening('full'), startUpdate: () => setUpdating(true),
    signOut: async () => { await api('/logout', { method: 'POST' }).catch(() => {}); setAuth(false); setMe((m) => ({ ...m, role: null })); },
    pickEpisodes: setPick, me, guest: me?.role === 'guest',
  }), [say, open, close, play, launch, update, me]);

  return (
    <Ctx.Provider value={value}>
      <div className="backdrop" aria-hidden="true" />
      {auth === false && opening === 'off' && (route.view === 'join' ? <Join code={route.code} onIn={signedIn} /> : <Login guestDoor={me?.guestDoor} onIn={signedIn} />)}
      {auth && guest && (
        <div className={`app guest ${opening !== 'off' ? 'waiting' : ''}`} inert={locked ? '' : undefined}>
          <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main').focus(); }}>Skip to content</a>
          <Nav route={route} guest />
          <main key={keyOf(route)} id="main" tabIndex={-1} className="view">
            <Suspense fallback={<div className="page wait" />}>
              {route.view === 'home' ? <Home guest />
                : route.view === 'stream' && streamById(route.id)?.kind === 'video' ? <Stream id={route.id} mood={route.mood} />
                : route.view === 'tv' ? <TvApp code={route.tab || ''} />
                : <Library tab={route.tab} guest />}
            </Suspense>
          </main>
          <MiniPlayer />
        </div>
      )}
      {auth && !guest && (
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
              {route.view === 'indexers' && <Indexers />}
              {route.view === 'settings' && <Settings tab={route.tab} />}
              {route.view === 'shared' && <Shared />}
              {route.view === 'setup' && <Setup step={route.tab} />}
              {route.view === 'tv' && <TvApp code={route.tab || ''} />}
            </Suspense>
          </main>
          <MiniPlayer />
        </div>
      )}
      {auth && !guest && opening === 'off' && !locked && <UpdateNotice />}
      <Suspense fallback={null}>
        {detail && <Detail key={`${detail.type}${detail.id}`} item={detail} />}
        {finder && <Finder onClose={() => setFinder(false)} />}
        {auth && playerOpen && <NowPlaying />}
        {choose && <PlaySheet what={choose} onClose={() => setChoose(null)} />}
        {doomed && <DeleteSheet what={doomed} onClose={() => setDoomed(null)} onDone={(d) => removed(doomed, d)} />}
        {pick && <Picker release={pick} onClose={() => setPick(null)} />}
        {film && <Cinema {...film} onClose={() => setFilm(null)} onOther={() => { setFilm(null); setChoose(film.what); }} onNext={(f) => setFilm((x) => (x ? { ...x, file: f } : x))} />}
      </Suspense>
      {updating && <Updating from={update?.version} onClose={() => setUpdating(false)} />}
      <Toast t={toast} />
      {opening !== 'off' && <Ident mode={opening} onDone={() => setOpening('off')} />}
    </Ctx.Provider>
  );
}

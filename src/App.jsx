import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { streamById } from './data.js';
import { transition, openFrom, closeTo } from './lib/vt.js';
import { usePrefs } from './lib/prefs.js';
import Ident, { openingMode } from './components/Ident.jsx';
import Ambient from './components/Ambient.jsx';
import Dock from './components/Dock.jsx';
import Login from './components/Login.jsx';
import Home from './components/Home.jsx';
import Stream from './components/Stream.jsx';
import Downloads from './components/Downloads.jsx';
import Library from './components/Library.jsx';
import Services from './components/Services.jsx';
import Settings from './components/Settings.jsx';
import Detail from './components/Detail.jsx';
import Finder from './components/Finder.jsx';
import Toast from './components/Toast.jsx';
import { UpdateNotice, Updating } from './components/Update.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const parse = () => {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 's' && streamById(b)) return { view: 'stream', id: b, mood: c || null };
  if (['downloads', 'library', 'services', 'settings'].includes(a)) return { view: a };
  return { view: 'home' };
};
const keyOf = (r) => (r.view === 'stream' ? `s-${r.id}` : r.view);

export default function App() {
  const [opening, setOpening] = useState(openingMode);
  const [auth, setAuth] = useState(null);
  const [route, setRoute] = useState(parse);
  const [toast, setToast] = useState(null);
  const [torrents, setTorrents] = useState([]);
  const [detail, setDetail] = useState(null);
  const [finder, setFinder] = useState(false);
  const [art, setArt] = useState(null);
  const [update, setUpdate] = useState(null);
  const [updating, setUpdating] = useState(false);
  const { calm } = usePrefs();
  const timer = useRef();
  const now = useRef(route); now.current = route;

  useEffect(() => {
    const go = () => {
      const next = parse();
      const move = () => { setDetail(null); setFinder(false); setRoute(next); scrollTo({ top: 0, behavior: 'instant' }); };
      if (keyOf(next) === keyOf(now.current)) setRoute(next); else { setArt(null); transition('iris', move); }
    };
    const out = () => setAuth(false);
    addEventListener('hashchange', go); addEventListener('radiant:signedout', out);
    api('/session').then((s) => setAuth(s.authed)).catch(() => setAuth(false));
    return () => { removeEventListener('hashchange', go); removeEventListener('radiant:signedout', out); };
  }, []);

  useEffect(() => {
    if (!auth) return undefined;
    let live = true;
    const load = () => !document.hidden && api('/downloads').then((x) => live && setTorrents(x)).catch(() => {});
    const look = () => api('/update').then((u) => live && setUpdate(u)).catch(() => {});
    load(); look();
    const a = setInterval(load, 5000), b = setInterval(look, 30 * 60 * 1000);
    return () => { live = false; clearInterval(a); clearInterval(b); };
  }, [auth]);

  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && auth) { e.preventDefault(); setFinder((f) => !f); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [auth]);
  useEffect(() => { document.body.classList.toggle('locked', !!detail || finder); }, [detail, finder]);

  const say = useCallback((kind, msg) => {
    clearTimeout(timer.current); setToast({ kind, msg, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 4600);
  }, []);
  const open = useCallback((item, el) => openFrom(el, () => { setFinder(false); setDetail(item); }), []);
  const close = useCallback(() => closeTo(() => setDetail(null)), []);
  const value = useMemo(() => ({
    say, open, close, setArt, torrents, calm, update, setUpdate,
    find: () => setFinder(true), replay: () => setOpening('full'), startUpdate: () => setUpdating(true),
    signOut: async () => { await api('/logout', { method: 'POST' }).catch(() => {}); setAuth(false); },
  }), [say, open, close, torrents, calm, update]);

  return (
    <Ctx.Provider value={value}>
      <Ambient art={detail?.backdrop || detail?.poster || art} />
      {auth === false && opening === 'off' && <Login onIn={() => setAuth(true)} />}
      {auth && (
        <div className={`app ${opening !== 'off' ? 'waiting' : ''}`} inert={detail || finder ? '' : undefined}>
          <main key={keyOf(route)} className="view">
            {route.view === 'home' && <Home />}
            {route.view === 'stream' && <Stream id={route.id} mood={route.mood} />}
            {route.view === 'downloads' && <Downloads />}
            {route.view === 'library' && <Library />}
            {route.view === 'services' && <Services />}
            {route.view === 'settings' && <Settings />}
          </main>
          <Dock route={route} />
        </div>
      )}
      {auth && opening === 'off' && <UpdateNotice />}
      {detail && <Detail item={detail} />}
      {finder && <Finder onClose={() => setFinder(false)} />}
      {updating && <Updating from={update?.version} onClose={() => setUpdating(false)} />}
      <Toast t={toast} />
      {opening !== 'off' && <Ident mode={opening} onDone={() => setOpening('off')} />}
    </Ctx.Provider>
  );
}

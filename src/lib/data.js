// One cache for everything the pages read. A page you've seen opens at once with what it showed last,
// then updates quietly.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../api.js';
const store = new Map(); // path -> { data, error, at, wait }
const subs = new Map();
const tell = (k) => subs.get(k)?.forEach((f) => f());
export function load(path, maxAge = 0) {
  const had = store.get(path);
  if (had?.wait) return had.wait;
  if (had && !had.error && Date.now() - had.at < maxAge) return Promise.resolve(had.data);
  const wait = api(path).then((data) => {
    const same = had?.data !== undefined && JSON.stringify(had.data) === JSON.stringify(data);
    store.set(path, { data: same ? had.data : data, error: null, at: Date.now() }); if (!same || had.error) tell(path); return data;
  }, (e) => { store.set(path, { data: had?.data, error: e.message, at: Date.now() }); tell(path); throw e; });
  store.set(path, { ...(had || { at: 0 }), wait });
  return wait;
}
export const put = (path, data) => { store.set(path, { data, error: null, at: Date.now() }); tell(path); };
// Marks lists as out of date; the ones on screen reload now.
export function stale(...prefixes) {
  for (const [k, v] of store) if (prefixes.some((p) => k.startsWith(p))) { if (subs.get(k)?.size) { v.at = 0; load(k).catch(() => {}); } else store.delete(k); }
}
const NONE = {};
export function useData(path, { maxAge = 20000, every = 0 } = {}) {
  const sub = useCallback((f) => { if (!path) return () => {}; if (!subs.has(path)) subs.set(path, new Set()); subs.get(path).add(f); return () => subs.get(path).delete(f); }, [path]);
  const version = useRef(NONE);
  const snap = useSyncExternalStore(sub, () => {
    const v = path && store.get(path), o = version.current;
    if (!v) return NONE;
    if (o.path === path && o.data === v.data && o.error === v.error) return o;
    version.current = { path, data: v.data, error: v.error }; return version.current;
  });
  useEffect(() => {
    if (!path) return undefined;
    load(path, maxAge).catch(() => {});
    if (!every) return undefined;
    const t = setInterval(() => !document.hidden && load(path).catch(() => {}), every);
    return () => clearInterval(t);
  }, [path, every, maxAge]);
  return { data: snap.data, error: snap.error, loading: snap.data === undefined && !snap.error };
}
// True once the element has come near the screen, so rows further down load when needed.
export function useNear(margin = '600px') {
  const ref = useRef(null), [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !ref.current) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: margin });
    io.observe(ref.current); return () => io.disconnect();
  }, [near, margin]);
  return [ref, near];
}

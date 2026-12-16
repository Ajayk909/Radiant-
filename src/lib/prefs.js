import { useSyncExternalStore } from 'react';
const DEF = { sound: true, calm: false, opening: 'full' };
let p = DEF;
try { p = { ...DEF, ...JSON.parse(localStorage.getItem('radiant.prefs') || '{}') }; } catch { /* storage off */ }
const subs = new Set();
const paint = () => document.documentElement.classList.toggle('calm', p.calm);
paint();
export const getPrefs = () => p;
export const setPref = (k, v) => {
  p = { ...p, [k]: v }; paint();
  try { localStorage.setItem('radiant.prefs', JSON.stringify(p)); } catch { /* storage off */ }
  subs.forEach((f) => f());
};
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getPrefs);
export const isStill = () => p.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;

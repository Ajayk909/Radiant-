import { useSyncExternalStore } from 'react';
const DEF = { sound: true, calm: false, opening: 'full', theme: 'blush', accent: 'rose', glass: 'clear', cards: 'm', player: null, visual: 'bloom', hidden: [] };
let p = DEF;
try { p = { ...DEF, ...JSON.parse(localStorage.getItem('radiant.prefs') || '{}') }; } catch { /* storage off */ }
const subs = new Set(), night = matchMedia('(prefers-color-scheme: dark)');
const paint = () => {
  const r = document.documentElement, dark = p.theme === 'night' || (p.theme === 'auto' && night.matches);
  r.classList.toggle('calm', p.calm);
  r.dataset.theme = dark ? 'night' : 'blush'; r.dataset.accent = p.accent; r.dataset.glass = p.glass; r.dataset.cards = p.cards;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#180f15' : '#fbeff3');
};
paint(); night.addEventListener('change', paint);
export const getPrefs = () => p;
export const setPref = (k, v) => {
  p = { ...p, [k]: v }; paint();
  try { localStorage.setItem('radiant.prefs', JSON.stringify(p)); } catch { /* storage off */ }
  subs.forEach((f) => f());
};
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getPrefs);
export const isStill = () => p.calm || matchMedia('(prefers-reduced-motion: reduce)').matches;

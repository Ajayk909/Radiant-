import { useSyncExternalStore } from 'react';
const DEF = { sound: true, calm: false, opening: 'full', look: 'plum', theme: 'blush', accent: 'rose', glass: 'clear', cards: 'm', player: null, visual: 'bloom', hidden: [], list: [] };
let p = DEF;
try { p = { ...DEF, ...JSON.parse(localStorage.getItem('radiant.prefs') || '{}') }; } catch { /* storage off */ }
const subs = new Set(), night = matchMedia('(prefers-color-scheme: dark)');
const paint = () => {
  // Neon Plum and Noir are dark looks of their own; Classic keeps the light/dark choice
  const look = ['plum', 'noir', 'classic'].includes(p.look) ? p.look : 'plum';
  const dark = look !== 'classic' || p.theme === 'night' || (p.theme === 'auto' && night.matches), r = document.documentElement;
  r.classList.toggle('calm', p.calm);
  r.dataset.look = look;
  r.dataset.theme = dark ? 'night' : 'blush'; r.dataset.accent = look === 'classic' ? p.accent : 'rose'; r.dataset.glass = p.glass; r.dataset.cards = p.cards;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', look === 'noir' ? '#14112a' : look === 'plum' ? '#0d0810' : dark ? '#180f15' : '#fbeff3');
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
export const lookOf = () => document.documentElement.dataset.look || 'plum';
// My list: titles saved with the heart, kept on this device
export const inList = (x) => (p.list || []).some((y) => y.type === x.type && y.id === x.id);
export const toggleList = (x) => setPref('list', inList(x) ? p.list.filter((y) => !(y.type === x.type && y.id === x.id))
  : [{ type: x.type, id: x.id, title: x.title, poster: x.poster, backdrop: x.backdrop, year: x.year, status: x.status }, ...(p.list || [])].slice(0, 60));

// Page changes open like an iris from wherever you clicked; posters fly into their detail page.
// Uses the browser's View Transitions (Edge, Chrome, Safari). Elsewhere the change is instant.
import { flushSync } from 'react-dom';
import { isStill } from './prefs.js';
let last = null;
addEventListener('pointerdown', (e) => { last = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
addEventListener('keydown', () => { last = null; }, { capture: true, passive: true });

export function transition(kind, fn) {
  if (!document.startViewTransition || document.hidden || isStill()) { fn(); return Promise.resolve(); }
  const r = document.documentElement;
  const at = last || { x: innerWidth / 2, y: innerHeight / 2 };
  r.style.setProperty('--ix', `${at.x}px`); r.style.setProperty('--iy', `${at.y}px`);
  r.dataset.vt = kind;
  const t = document.startViewTransition(() => flushSync(fn));
  t.ready.catch(() => {});
  return t.finished.catch(() => {}).then(() => { delete r.dataset.vt; });
}
const NAME = 'lit-poster';
let origin = null;
export function openFrom(el, fn) {
  origin = el;
  if (el) el.style.viewTransitionName = NAME;
  return transition('poster', () => { if (el) el.style.viewTransitionName = ''; fn(); });
}
export function closeTo(fn) {
  const el = origin; origin = null;
  return transition('poster', () => { fn(); if (el?.isConnected) el.style.viewTransitionName = NAME; })
    .then(() => { if (el) el.style.viewTransitionName = ''; });
}

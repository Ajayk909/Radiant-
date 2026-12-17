// Pages cross-fade; artwork flies into its title page. Uses the browser's View Transitions where it has them.
import { flushSync } from 'react-dom';
import { isStill } from './prefs.js';
export function transition(kind, fn) {
  if (!document.startViewTransition || document.hidden || isStill()) { fn(); return Promise.resolve(); }
  const r = document.documentElement; r.dataset.vt = kind;
  const t = document.startViewTransition(() => flushSync(fn));
  t.ready.catch(() => {});
  return t.finished.catch(() => {}).then(() => { delete r.dataset.vt; });
}
const NAME = 'title-art';
let origin = null;
export function openFrom(el, fn) {
  origin = el;
  if (el) el.style.viewTransitionName = NAME;
  return transition('title', () => { if (el) el.style.viewTransitionName = ''; fn(); });
}
export function closeTo(fn) {
  const el = origin; origin = null;
  return transition('title', () => { fn(); if (el?.isConnected) el.style.viewTransitionName = NAME; }).then(() => { if (el) el.style.viewTransitionName = ''; });
}

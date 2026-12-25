// Where you are in each book, kept on this device: { [file]: { pct, loc, at } }
const KEY = 'radiant.read';
const subs = new Set();
const all = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const readingOf = (file) => all()[file] || null;
export function saveReading(file, pct, loc) {
  const a = all();
  a[file] = { pct: Math.max(0, Math.min(1, pct || 0)), loc: loc ?? null, at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* storage off: reading still works, the place isn't kept */ }
  subs.forEach((f) => f());
}
export function forgetReading(file) {
  const a = all(); delete a[file];
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export const onReading = (f) => { subs.add(f); return () => subs.delete(f); };
export const allReading = all;

// Reader settings, the same for every book
const SKEY = 'radiant.reader';
export const readerPrefs = () => { try { return { theme: 'dark', size: 100, fit: 'height', rtl: false, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch { return { theme: 'dark', size: 100, fit: 'height', rtl: false }; } };
export const setReaderPrefs = (p) => { try { localStorage.setItem(SKEY, JSON.stringify({ ...readerPrefs(), ...p })); } catch { /* ignore */ } };

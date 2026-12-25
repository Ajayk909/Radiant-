// Where something can be played. In Radiant's Windows app, window.radiantPC opens players on this PC.
import { useSyncExternalStore } from 'react';
export const pc = window.radiantPC || null;
let found = null;
export const pcPlayers = () => (pc ? (found ??= pc.players().catch(() => { found = null; return []; })) : Promise.resolve([]));
export const isAudio = (f) => /\.(mp3|flac|m4a|m4b|aac|ogg|opus|wav|wma|aiff?)$/i.test(f);
export const streamUrl = (f) => `/api/stream?file=${encodeURIComponent(f)}`;
// A browser that plays HLS itself (Safari on iPhone, iPad and Mac; Chrome and Edge on Android) gets Jellyfin's converted stream
export const hlsOk = () => !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
export const webApp = (port, path = '/') => `${location.protocol}//${location.hostname}:${port}${path}`;

// "Jump back in": the last things you played, kept in this browser.
const KEY = 'radiant.recent', subs = new Set();
let recent = []; try { recent = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { /* storage off */ }
const save = (r) => { recent = r; try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* storage off */ } subs.forEach((f) => f()); };
export const remember = ({ id, type, title, poster, backdrop, year }) => id && save([{ id, type, title, poster, backdrop, year, at: Date.now() }, ...recent.filter((x) => !(x.id === id && x.type === type))].slice(0, 12));
export const forget = (type, id) => save(recent.filter((x) => !(x.id === id && x.type === type)));
export const forgetAll = () => save([]);
export const useRecent = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => recent);

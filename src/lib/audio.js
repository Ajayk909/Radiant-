// The audio player: one <audio> element, a queue, and an ear for the beat.
import { useSyncExternalStore } from 'react';
import { streamUrl } from './play.js';
const el = new Audio(); el.preload = 'metadata';
let s = { queue: [], i: -1, playing: false, waiting: false, time: 0, length: 0, volume: 0.9, muted: false, speed: 1, shuffle: false, repeat: 'off', open: false, error: null };
try { s.volume = JSON.parse(localStorage.getItem('radiant.volume') ?? '0.9'); } catch { /* storage off */ }
el.volume = s.volume;
const subs = new Set();
const set = (p) => { s = { ...s, ...p }; subs.forEach((f) => f()); };
const sub = (f) => { subs.add(f); return () => subs.delete(f); };
export const useAudio = (pick = (x) => x) => useSyncExternalStore(sub, () => pick(s));
export const current = () => s.queue[s.i] || null;

// Audiobooks and long tracks remember where you stopped.
const PLACE = 'radiant.places';
const places = () => { try { return JSON.parse(localStorage.getItem(PLACE) || '{}'); } catch { return {}; } };
let savedAt = 0;
function keepPlace() {
  const t = current(); if (!t || !(el.duration > 1200)) return;
  const p = places(); delete p[t.file];
  if (el.currentTime > 30 && el.currentTime < el.duration - 30) p[t.file] = Math.floor(el.currentTime);
  try { localStorage.setItem(PLACE, JSON.stringify(Object.fromEntries(Object.entries(p).slice(-200)))); } catch { /* storage off */ }
}

let ctx, an, freq, wave;
function listen() { // connects the analyser; needs a click first, so it runs when you press play
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.72;
    ctx.createMediaElementSource(el).connect(an); an.connect(ctx.destination);
    freq = new Uint8Array(an.frequencyBinCount); wave = new Uint8Array(an.fftSize);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
// What the music is doing right now. A beat is a jump in the low notes well above their recent average.
const past = new Float32Array(43); let pi = 0, lastBeat = 0, pulse = 0, stamp = 0, out = { bass: 0, mid: 0, high: 0, beat: false, pulse: 0, freq: null, wave: null };
const band = (a, b) => { let v = 0; for (let i = a; i < b; i++) v += freq[i]; return v / (b - a) / 255; };
export function hear(now = performance.now()) {
  if (now === stamp) return out; // several views share one reading per frame
  const dt = Math.min(100, now - stamp); stamp = now; pulse *= Math.exp(-dt / 170);
  if (!an) return out;
  an.getByteFrequencyData(freq); an.getByteTimeDomainData(wave);
  const hz = ctx.sampleRate / an.fftSize, bin = (f) => Math.max(1, Math.round(f / hz));
  const bass = band(1, bin(140) + 1), mid = band(bin(300), bin(2000)), high = band(bin(3000), bin(10000));
  let mean = 0; for (const v of past) mean += v; mean /= past.length;
  const beat = bass > 0.22 && bass > mean * 1.16 && now - lastBeat > 230;
  past[pi] = bass; pi = (pi + 1) % past.length;
  if (beat) { lastBeat = now; pulse = 1; }
  out = { bass, mid, high, beat, pulse, freq, wave };
  return out;
}

function start(i, play = true) {
  const t = s.queue[i]; if (!t) return;
  keepPlace(); el.src = streamUrl(t.file); el.playbackRate = s.speed;
  const at = places()[t.file]; if (at) el.addEventListener('loadedmetadata', () => { el.currentTime = at; }, { once: true });
  set({ i, time: at || 0, length: t.duration || 0, error: null });
  if (play) { listen(); el.play().catch(() => {}); }
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || '', album: t.album || '', artwork: t.cover ? [{ src: t.cover }] : [] });
}
const toQueue = (a) => a.tracks.map((t) => ({ ...t, artist: t.artist || a.artist, album: a.title, cover: a.cover, kind: a.kind }));
export const playAlbum = (a, i = 0) => { set({ queue: toQueue(a), open: true }); start(i); };
export const playFiles = (files, title) => playAlbum({ title, artist: null, cover: null, kind: 'music', tracks: files.map((f) => ({ file: f.file, title: f.label.replace(/\.[^.]+$/, '') })) });
export const enqueue = (a) => { const had = s.queue.length; set({ queue: [...s.queue, ...toQueue(a)] }); if (!had) start(0); };
export const jump = (i) => start(i);
export const toggle = () => { if (!current()) return; if (el.paused) { listen(); el.play().catch(() => {}); } else el.pause(); };
export const seek = (t) => { if (Number.isFinite(t) && el.duration) { el.currentTime = Math.max(0, Math.min(el.duration - 0.2, t)); set({ time: el.currentTime }); } };
export const skip = (d) => seek(el.currentTime + d);
export const next = (auto = false) => {
  if (auto && s.repeat === 'one') { el.currentTime = 0; el.play().catch(() => {}); return; }
  const n = s.queue.length; if (!n) return;
  if (s.shuffle && n > 1) { let r; do r = Math.floor(Math.random() * n); while (r === s.i); start(r); return; }
  if (s.i + 1 < n) start(s.i + 1); else if (s.repeat === 'all' || !auto) start(0);
};
export const previous = () => { if (el.currentTime > 4 || s.i <= 0) seek(0); else start(s.i - 1); };
export const setVolume = (v) => { el.volume = v; el.muted = false; set({ volume: v, muted: false }); try { localStorage.setItem('radiant.volume', JSON.stringify(v)); } catch { /* storage off */ } };
export const mute = () => { el.muted = !el.muted; set({ muted: el.muted }); };
export const setSpeed = (v) => { el.playbackRate = v; set({ speed: v }); };
export const setMode = (p) => set(p);
export const show = (open) => set({ open });
export const stop = () => { keepPlace(); el.pause(); el.removeAttribute('src'); el.load(); set({ queue: [], i: -1, playing: false, open: false, time: 0, length: 0 }); };

el.addEventListener('play', () => set({ playing: true }));
el.addEventListener('pause', () => { keepPlace(); set({ playing: false }); });
el.addEventListener('waiting', () => set({ waiting: true }));
el.addEventListener('playing', () => set({ waiting: false }));
el.addEventListener('timeupdate', () => { if (Math.abs(el.currentTime - s.time) > 0.2) set({ time: el.currentTime }); if (Date.now() - savedAt > 8000) { savedAt = Date.now(); keepPlace(); } });
el.addEventListener('durationchange', () => Number.isFinite(el.duration) && set({ length: el.duration }));
el.addEventListener('ended', () => next(true));
el.addEventListener('error', () => el.getAttribute('src') && set({ playing: false, waiting: false, error: "This browser can't play that file. Try it in VLC from Radiant's Windows app." }));
addEventListener('pagehide', keepPlace);
if ('mediaSession' in navigator) for (const [k, f] of [['play', toggle], ['pause', toggle], ['nexttrack', () => next()], ['previoustrack', previous], ['seekbackward', () => skip(-15)], ['seekforward', () => skip(30)]]) { try { navigator.mediaSession.setActionHandler(k, f); } catch { /* not supported */ } }
export const clock = (t) => { if (!Number.isFinite(t)) return '0:00'; const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = String(Math.floor(t % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };

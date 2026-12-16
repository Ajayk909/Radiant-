// The Radiant sting, synthesized live so it lands on the same clock as the picture.
// Browsers stay silent until you've interacted with the page; then this simply doesn't play.
import { getPrefs } from './prefs.js';
let ctx = null;
const audio = () => { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); return ctx; };
let noiseBuf, roomBuf;
function noise(c) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function room(c) {
  if (!roomBuf) {
    const n = c.sampleRate * 3; roomBuf = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = roomBuf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
  }
  const v = c.createConvolver(); v.buffer = roomBuf; return v;
}
function tone(c, out, f, t, dur, vol, { type = 'sine', to, attack = 0.01 } = {}) {
  const o = c.createOscillator(), g = c.createGain(); o.type = type;
  o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function air(c, out, t, dur, from, to, vol, peak) {
  const s = c.createBufferSource(); s.buffer = noise(c); s.loop = true;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * peak); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.05);
}
// `from` is where in the 6.6 s sequence the picture starts (the short opening skips the build).
export async function playSting(from = 0) {
  if (!getPrefs().sound) return () => {};
  const c = audio();
  if (c.state !== 'running') { await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 60))]); if (c.state !== 'running') return () => {}; }
  const master = c.createGain(); master.gain.value = 0.55;
  const comp = c.createDynamicsCompressor(); const wet = c.createGain(); wet.gain.value = 0.38; const rv = room(c);
  master.connect(comp); master.connect(rv).connect(wet).connect(comp); comp.connect(c.destination);
  const z = c.currentTime - from; const on = (t) => t >= from - 0.01;
  if (on(0.1)) tone(c, master, 36, z + 0.1, 3.0, 0.5, { to: 58, attack: 2.2 });            // low anticipation
  if (on(0.9)) air(c, master, z + 0.9, 2.3, 220, 5200, 0.16, 0.85);                         // beams opening
  if (on(2.3)) air(c, master, z + 2.3, 0.95, 5200, 300, 0.2, 0.75);                         // beams drawn back in
  tone(c, master, 110, z + 3.2, 1.5, 0.95, { to: 37, attack: 0.006 });                      // impact
  air(c, master, z + 3.2, 0.3, 2600, 180, 0.3, 0.04);
  [146.83, 220, 293.66, 369.99].forEach((f, i) => tone(c, master, f, z + 3.22 + i * 0.045, 3.0, 0.11, { type: 'triangle', attack: 0.05 }));
  [1174.66, 1479.98, 1760, 2349.32].forEach((f, i) => tone(c, master, f, z + 3.5 + i * 0.12, 1.9, 0.035));  // shimmer
  return () => { const t = c.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(0, t + 0.5); setTimeout(() => { master.disconnect(); comp.disconnect(); wet.disconnect(); }, 900); };
}

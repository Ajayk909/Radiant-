import { useEffect, useRef } from 'react';
import { hear } from '../lib/audio.js';
import { isStill } from '../lib/prefs.js';

export const VISUALS = [['bloom', 'Bloom'], ['halo', 'Halo'], ['ribbons', 'Ribbons']];
export const PINK = [[255, 111, 160], [255, 176, 136]];
const TAU = Math.PI * 2, rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;

// Two colours from the cover, so the light matches the music. Pink and peach when there's no cover.
export async function palette(src) {
  if (!src) return PINK;
  try {
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data, bins = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const [r, gg, b] = [d[i], d[i + 1], d[i + 2]], hi = Math.max(r, gg, b), lo = Math.min(r, gg, b), sat = hi ? (hi - lo) / hi : 0;
      const hue = hi === lo ? 0 : hi === r ? ((gg - b) / (hi - lo) + 6) % 6 : hi === gg ? (b - r) / (hi - lo) + 2 : (r - gg) / (hi - lo) + 4, k = Math.round(hue * 2);
      const o = bins.get(k) || { w: 0, c: [0, 0, 0] }, w = sat * (hi / 255) + 0.02;
      o.w += w; o.c[0] += r * w; o.c[1] += gg * w; o.c[2] += b * w; bins.set(k, o);
    }
    const top = [...bins.values()].sort((a, b) => b.w - a.w).slice(0, 2).map((o) => { const x = o.c.map((v) => v / o.w), m = Math.max(...x, 1); return x.map((v) => Math.round(Math.min(255, (v / m) * 245 + 10))); });
    return top.length === 2 ? top : [top[0], PINK[1]];
  } catch { return PINK; }
}

const draw = {
  bloom(g, o) { // petals around the cover that swell with each part of the sound
    for (let l = 0; l < 3; l++) {
      g.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * TAU, s = o.level[Math.floor(Math.abs(((i + l * 13) % 120) - 60) * 0.95)];
        const r = o.R * (1.06 + l * 0.11) + Math.sin(a * (3 + l) + o.t * (1.2 - l * 0.5)) * (8 + o.mid * 34) + s * o.R * (0.34 + l * 0.14) + Math.cos(a - o.lean) * o.reach * 44;
        g.lineTo(o.cx + Math.cos(a) * r, o.cy + Math.sin(a) * r);
      }
      g.closePath(); g.fillStyle = rgba(l % 2 ? o.B : o.A, 0.15); g.fill(); g.strokeStyle = rgba(l % 2 ? o.B : o.A, 0.6 - l * 0.14); g.lineWidth = 1.5; g.stroke();
    }
  },
  halo(g, o) { // a ring of bars, low notes to high
    g.lineCap = 'round'; g.lineWidth = Math.max(2, (o.R * TAU) / 340);
    for (let i = 0; i < 192; i++) {
      const a = (i / 192) * TAU - TAU / 4 + o.t * 0.12, s = o.level[i < 96 ? i : 191 - i], r = o.R * 1.1, e = r + 3 + s * o.R * 0.75;
      g.strokeStyle = rgba(i % 2 ? o.A : o.B, 0.35 + s * 0.65); g.beginPath(); g.moveTo(o.cx + Math.cos(a) * r, o.cy + Math.sin(a) * r); g.lineTo(o.cx + Math.cos(a) * e, o.cy + Math.sin(a) * e); g.stroke();
    }
  },
  ribbons(g, o) { // the sound wave itself, in six strands
    for (let l = 0; l < 6; l++) {
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const u = i / 90, v = o.wave ? (o.wave[Math.floor(u * 1500) + l * 60] - 128) / 128 : 0, env = Math.sin(u * Math.PI);
        g.lineTo(u * o.w, o.cy + env * (v * (110 + l * 26) + Math.sin(u * (5 + l) + o.t * (1.4 + l * 0.2) + l) * (26 + o.bass * 110 + l * 7) + o.my * 60));
      }
      g.strokeStyle = rgba(l % 2 ? o.B : o.A, 0.65 - l * 0.08); g.lineWidth = 3.4 - l * 0.4 + o.high * 3; g.stroke();
    }
  },
};

// Draws the music. Every beat sends a ring and sparks outward; the pointer bends the light and a click adds a ring.
export default function Visual({ kind, colors, stage }) {
  const ref = useRef(null), now = useRef({}); now.current = { kind, colors };
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'), still = isStill(), rings = [], sparks = [], level = new Float32Array(96), m = { x: 0, y: 0, tx: 0, ty: 0 };
    let raf = 0, w = 0, h = 0, t = 0, last = 0, d = Math.min(devicePixelRatio || 1, 1.5), slow = 0, cx = 0, cy = 0, R = 140;
    const size = () => {
      w = c.offsetWidth; h = c.offsetHeight; c.width = Math.round(w * d); c.height = Math.round(h * d);
      const s = stage.current; if (!s) return;
      const b = s.parentElement.getBoundingClientRect(), o = c.getBoundingClientRect();
      cx = b.left - o.left + b.width / 2; cy = b.top - o.top + b.height / 2; R = s.offsetWidth / 2;
    };
    const ro = new ResizeObserver(size); ro.observe(c); if (stage.current) ro.observe(stage.current.parentElement);
    const move = (e) => { m.tx = e.clientX / innerWidth - 0.5; m.ty = e.clientY / innerHeight - 0.5; };
    const tap = (e) => { if (!e.target.closest('button,input,a,ol')) rings.push({ x: e.clientX, y: e.clientY, r: 10, a: 0.8 }); };
    const frame = (time) => {
      if (!still) raf = requestAnimationFrame(frame);
      if (document.hidden || !w) return;
      const gap = time - last, dt = Math.min(0.05, gap / 1000 || 0.016); last = time;
      slow = gap > 30 ? slow + 1 : Math.max(0, slow - 0.25);
      if (slow > 20 && d > 0.7) { d *= 0.75; slow = 0; size(); } // a slower PC gets fewer pixels, not fewer frames
      const { bass, mid, high, beat, pulse, freq, wave } = hear(time), { kind: k, colors: [A, B] } = now.current;
      t += dt * (0.35 + bass * 1.5); m.x += (m.tx - m.x) * 0.06; m.y += (m.ty - m.y) * 0.06;
      for (let i = 0; i < 96; i++) { const v = freq ? (freq[2 + Math.floor((i / 96) ** 1.9 * 420)] / 255) ** 1.7 : 0; level[i] += (v - level[i]) * (v > level[i] ? 0.55 : 0.14); }
      if (stage.current) stage.current.style.transform = still ? '' : `scale(${1 + pulse * 0.035 + bass * 0.02}) rotateX(${-m.y * 9}deg) rotateY(${m.x * 11}deg)`;
      if (beat && !still) {
        rings.push({ x: cx, y: cy, r: R * 1.02, a: 0.5 });
        for (let i = 0; i < 7; i++) { const a = Math.random() * TAU, v = 70 + Math.random() * 150; sparks.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, s: 1.5 + Math.random() * 3, c: Math.random() > 0.5 ? A : B }); }
      }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      const glow = g.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * (2.7 + pulse * 0.5));
      glow.addColorStop(0, rgba(A, 0.34 + pulse * 0.26)); glow.addColorStop(0.5, rgba(B, 0.12 + bass * 0.12)); glow.addColorStop(1, rgba(B, 0));
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
      (draw[k] || draw.bloom)(g, { cx, cy, R, w, t, A, B, bass, mid, high, wave, level, my: m.y, lean: Math.atan2(m.y, m.x), reach: Math.hypot(m.x, m.y) });
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.r += dt * (340 + bass * 260); r.a -= dt * 0.75;
        if (r.a <= 0) { rings.splice(i, 1); continue; }
        g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.strokeStyle = rgba(A, r.a); g.lineWidth = 2; g.stroke();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]; s.life -= dt * 0.8; if (s.life <= 0) { sparks.splice(i, 1); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.985; s.vy *= 0.985;
        g.beginPath(); g.arc(s.x, s.y, s.s * s.life, 0, TAU); g.fillStyle = rgba(s.c, s.life); g.fill();
      }
    };
    size(); raf = requestAnimationFrame(frame);
    addEventListener('pointermove', move, { passive: true }); addEventListener('pointerdown', tap);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerdown', tap); };
  }, [stage]);
  return <canvas className="np-canvas" ref={ref} aria-hidden="true" />;
}

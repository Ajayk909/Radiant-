import { useEffect, useRef } from 'react';
import { isStill } from '../lib/prefs.js';
// Streams without artwork are drawn in light: strings for music, sound waves for audiobooks, pages for books, an arcade grid for games.
const C = ['255,96,150', '255,138,118', '196,120,240', '110,176,250'];
const draw = {
  music(g, w, h, t, e) {
    const n = 26;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), x = w * (0.04 + u * 0.92), a = (6 + 34 * e) * Math.sin(u * Math.PI);
      g.strokeStyle = `rgba(${C[Math.min(3, Math.floor(Math.abs(u - 0.5) * 7.9))]},${0.22 + 0.5 * Math.sin(u * Math.PI)})`;
      g.lineWidth = 1 + 1.6 * Math.sin(u * Math.PI); g.beginPath();
      for (let y = 0; y <= h; y += 12) g.lineTo(x + a * Math.sin(y * 0.012 * (1 + (i % 5) * 0.22) + t * (1.4 + (i % 4) * 0.5) + i) * Math.sin((y / h) * Math.PI), y);
      g.stroke();
    }
  },
  audiobooks(g, w, h, t, e) {
    const cx = w * 0.5, cy = h * 0.8, m = Math.hypot(w, h);
    for (let i = 0; i < 22; i++) {
      const p = ((i + t * (0.35 + 0.5 * e)) % 22) / 22, r = 18 + p * m * 0.9;
      g.strokeStyle = `rgba(${C[Math.min(3, Math.floor(p * 4))]},${(1 - p) * 0.75})`; g.lineWidth = 1 + (1 - p) * 5;
      g.beginPath(); g.arc(cx, cy, r, -Math.PI * 0.94, -Math.PI * 0.06); g.stroke();
    }
  },
  books(g, w, h, t, e) {
    const x0 = w * 0.5, y0 = h * 0.98, n = 30;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5, a = u * (1.3 + 1.0 * e) + 0.05 * Math.sin(t * 0.8 + i * 0.35), L = h * 0.94;
      g.strokeStyle = `rgba(${C[Math.min(3, Math.floor(Math.abs(u) * 7.9))]},${0.75 - Math.abs(u)})`; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.sin(a) * L * 0.2, y0 - L * 0.55, x0 + Math.sin(a * 1.25) * L, y0 - Math.cos(a) * L); g.stroke();
    }
  },  // Games: a perspective grid running toward the horizon, like an old arcade
  games(g, w, h, t, e) {
    const hz = h * 0.34, cx = w * 0.62, sp = 0.35 + 0.6 * e;
    for (let i = -14; i <= 14; i++) {
      const u = Math.abs(i) / 14;
      g.strokeStyle = `rgba(${C[Math.min(3, Math.floor(u * 3.99))]},${0.5 - u * 0.35})`; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(cx + i * 6, hz); g.lineTo(cx + i * w * 0.16, h); g.stroke();
    }
    for (let k = 0; k < 14; k++) {
      const p = ((k + t * sp) % 14) / 14, y = hz + (h - hz) * p * p;
      g.strokeStyle = `rgba(${C[Math.min(3, Math.floor(p * 4))]},${0.15 + p * 0.55})`; g.lineWidth = 1 + p * 2;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
  },
};
export default function LightField({ kind, active = true }) {
  const ref = useRef(null), act = useRef(active); act.current = active;
  useEffect(() => {
    const c = ref.current, g = c.getContext('2d'); let raf = 0, e = act.current ? 1 : 0, seen = true, last = 0, t = 3;
    const paint = () => {
      const r = c.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight, d = Math.min(devicePixelRatio || 1, 1.5); if (!r.width) return;
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); (draw[kind] || draw.music)(g, w, h, t, e);
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (!seen || document.hidden || now - last < 32) return;
      const dt = Math.min(0.06, (now - last) / 1000); last = now;
      e += ((act.current ? 1 : 0) - e) * 0.07; t += dt * (0.25 + 0.9 * e); paint();
    };
    const io = new IntersectionObserver(([x]) => { seen = x.isIntersecting; }); io.observe(c);
    const ro = new ResizeObserver(paint); ro.observe(c);
    if (!isStill()) raf = requestAnimationFrame(loop); else paint();
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, [kind]);
  return <canvas className="lightfield" ref={ref} aria-hidden="true" />;
}

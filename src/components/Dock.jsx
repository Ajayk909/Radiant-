import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { House, FilmSlate, Television, MusicNotes, Headphones, BookOpen, DownloadSimple, Stack, Graph, MagnifyingGlass, SlidersHorizontal } from '@phosphor-icons/react';
import { STREAMS } from '../data.js';
import { useApp } from '../App.jsx';
import { fmtBytes } from '../api.js';

export const STREAM_ICON = { movies: FilmSlate, tv: Television, music: MusicNotes, audiobooks: Headphones, books: BookOpen };

// Real refraction: a displacement map bends what's behind the glass near its rim.
// Only Chromium (Edge, Chrome) can use SVG filters on a backdrop; other browsers get frosted glass.
const canRefract = typeof window !== 'undefined' && !!window.chrome && CSS.supports('backdrop-filter', 'url(#a)');
function useRefraction(ref) {
  const [map, setMap] = useState(null);
  useEffect(() => {
    if (!canRefract || !ref.current) return undefined;
    const build = () => {
      const w = ref.current.offsetWidth, h = ref.current.offsetHeight; if (!w) return;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), im = g.createImageData(w, h);
      const R = h / 2, rim = h * 0.46;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const cx = Math.max(R, Math.min(w - R, x + 0.5)), dx = x + 0.5 - cx, dy = y + 0.5 - R, l = Math.hypot(dx, dy) || 1;
        const k = Math.max(0, Math.min(1, 1 - (R - l) / rim)) ** 2.4, i = (y * w + x) * 4;
        im.data[i] = 128 - (dx / l) * k * 127; im.data[i + 1] = 128 - (dy / l) * k * 127; im.data[i + 2] = 128; im.data[i + 3] = 255;
      }
      g.putImageData(im, 0, 0); setMap({ w, h, url: c.toDataURL() });
    };
    build(); const ro = new ResizeObserver(build); ro.observe(ref.current); return () => ro.disconnect();
  }, [ref]);
  return map;
}

function Item({ it, x, on, badge }) {
  const el = useRef(null);
  const d = useTransform(x, (v) => { const r = el.current; if (!r || v < 0) return 999; return v - (r.offsetLeft + r.offsetWidth / 2); });
  const s = useSpring(useTransform(d, [-110, 0, 110], [1, 1.34, 1]), { stiffness: 340, damping: 26, mass: 0.5 });
  const y = useTransform(s, [1, 1.34], [0, -9]);
  const Tag = it.href ? motion.a : motion.button;
  return (
    <Tag ref={el} href={it.href} onClick={it.act} className={`dock-item ${on ? 'on' : ''} ${it.wide ? 'wide' : ''}`} aria-label={it.name} aria-current={on ? 'page' : undefined} style={{ scale: s, y }} whileTap={{ scale: 0.94 }}>
      {on && <motion.span layoutId="dock-light" className="dock-light" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
      <it.icon size={22} weight={on ? 'fill' : 'regular'} />
      {badge}
      <span className="dock-tip">{it.name}</span>
    </Tag>
  );
}

export default function Dock({ route }) {
  const { find, torrents, update } = useApp();
  const ref = useRef(null), x = useMotionValue(-1), map = useRefraction(ref);
  const speed = torrents.reduce((a, t) => a + t.dlspeed, 0);
  const groups = [
    [{ id: 'home', name: 'Home', icon: House, href: '#/' }, ...STREAMS.map((s) => ({ id: `s-${s.id}`, name: s.name, icon: STREAM_ICON[s.id], href: `#/s/${s.id}`, wide: true }))],
    [{ id: 'downloads', name: speed ? `Downloads, ${fmtBytes(speed)}/s` : 'Downloads', icon: DownloadSimple, href: '#/downloads' }, { id: 'library', name: 'Library', icon: Stack, href: '#/library' }, { id: 'services', name: 'Services', icon: Graph, href: '#/services' }],
    [{ id: 'find', name: 'Search (Ctrl K)', icon: MagnifyingGlass, act: find }, { id: 'settings', name: update?.available ? 'Settings, update ready' : 'Settings', icon: SlidersHorizontal, href: '#/settings' }],
  ];
  const cur = route.view === 'stream' ? `s-${route.id}` : route.view;
  return (
    <>
      {map && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="dock-lens" x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} result="map" preserveAspectRatio="none" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="soft" />
          <feDisplacementMap in="soft" in2="map" scale="64" xChannelSelector="R" yChannelSelector="G" />
        </filter></svg>
      )}
      <nav className="dock" ref={ref} aria-label="Main" onPointerMove={(e) => e.pointerType === 'mouse' && x.set(e.clientX - ref.current.getBoundingClientRect().left)} onPointerLeave={() => x.set(-1)}
        style={map ? { backdropFilter: 'url(#dock-lens) saturate(1.5) brightness(.82)' } : undefined}>
        {groups.map((g, i) => (
          <div className="dock-group" key={i}>
            {g.map((it) => <Item key={it.id} it={it} x={x} on={cur === it.id} badge={(it.id === 'downloads' && speed > 0) || (it.id === 'settings' && update?.available) ? <i className="dock-badge" /> : null} />)}
          </div>
        ))}
      </nav>
    </>
  );
}

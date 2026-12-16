import { memo, useCallback, useRef } from 'react';
import { Star } from '@phosphor-icons/react';
import { tmdb } from '../api.js';
export const STATUS = { 5: 'In your library', 4: 'Partly in your library', 3: 'Downloading', 2: 'Requested' };
// Light follows the pointer across the grid: the edges nearest to it catch it.
export function LitGrid({ children, className = 'grid' }) {
  const ref = useRef(null), raf = useRef(0);
  const move = useCallback((e) => {
    if (e.pointerType !== 'mouse') return;
    const { clientX: x, clientY: y } = e;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => ref.current?.querySelectorAll('.frame').forEach((f) => {
      const r = f.getBoundingClientRect();
      f.style.setProperty('--x', `${x - r.left}px`); f.style.setProperty('--y', `${y - r.top}px`);
    }));
  }, []);
  return <div className={className} ref={ref} onPointerMove={move}>{children}</div>;
}
// `unlit` titles (wanted, not here yet) stay dark. `lit` 0 to 1 raises the light as they download.
export default memo(function Poster({ item, i = 0, onOpen, unlit = false, lit = 0, note }) {
  const frame = useRef(null);
  const tilt = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, s = frame.current.style;
    s.setProperty('--rx', `${(0.5 - y) * 13}deg`); s.setProperty('--ry', `${(x - 0.5) * 15}deg`);
    s.setProperty('--fx', `${x * 100}%`); s.setProperty('--fy', `${y * 100}%`);
  };
  const rest = () => { const s = frame.current.style; s.setProperty('--rx', '0deg'); s.setProperty('--ry', '0deg'); };
  const owned = item.status === 5 || item.status === 4;
  const src = tmdb(item.poster, 'w342');
  const Tag = onOpen ? 'button' : 'div';
  return (
    <Tag className={`poster ${unlit ? 'unlit' : ''} ${owned ? 'owned' : ''}`} style={{ '--i': Math.min(i, 16) }}
      onClick={onOpen ? () => onOpen(item, frame.current) : undefined} onPointerMove={tilt} onPointerLeave={rest}>
      <div className="frame" ref={frame}>
        {src ? <img src={src} alt="" loading="lazy" draggable="false" /> : <span className="noart">{item.title}</span>}
        {unlit && lit > 0 && src && <img className="rising" src={src} alt="" style={{ clipPath: `inset(${(1 - lit) * 100}% 0 0 0)` }} />}
        {owned && <i className="foil" />}
      </div>
      <span className="t">{item.title}</span>
      <span className="y">{note || (STATUS[item.status] ?? <>{item.year}{item.rating ? <><Star size={12} weight="fill" /> {item.rating.toFixed(1)}</> : null}</>)}</span>
    </Tag>
  );
});
export const SkeletonGrid = ({ n = 14 }) => <div className="grid" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ '--i': i }} />)}</div>;

import { useEffect, useRef } from 'react';
import { Pause, Play, SkipBack, SkipForward, X } from '@phosphor-icons/react';
import { hear, next, previous, show, stop, toggle, useAudio } from '../lib/audio.js';
import { isStill } from '../lib/prefs.js';
import { Cover } from './Albums.jsx';

// Five bars that move with what's playing.
function Bars({ on }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!on || isStill()) return undefined;
    let raf = 0; const el = [...ref.current.children], at = [2, 6, 14, 34, 90];
    const f = (now) => {
      raf = requestAnimationFrame(f);
      const { freq } = hear(now);
      if (freq) el.forEach((b, i) => { b.style.transform = `scaleY(${0.15 + 0.85 * (freq[at[i]] / 255) ** 1.6})`; });
    };
    raf = requestAnimationFrame(f);
    return () => { cancelAnimationFrame(raf); el.forEach((b) => { b.style.transform = ''; }); };
  }, [on]);
  return <span className="bars" ref={ref} aria-hidden="true"><i /><i /><i /><i /><i /></span>;
}
const Thread = () => { const v = useAudio((s) => (s.length ? Math.round((s.time / s.length) * 500) / 500 : 0)); return <span className="thin"><i style={{ transform: `scaleX(${v})` }} /></span>; };

export default function MiniPlayer() {
  const t = useAudio((s) => s.queue[s.i]), playing = useAudio((s) => s.playing), open = useAudio((s) => s.open);
  if (!t || open) return null;
  return (
    <aside className="mini glass" aria-label="Now playing">
      <button className="mini-main" onClick={() => show(true)} aria-label={`Open the player: ${t.title}`}><span className="mini-art"><Cover a={t} /></span><span className="mini-t"><b>{t.title}</b><small>{t.artist || t.album}</small></span><Bars on={playing} /></button>
      <button className="btn round quiet" onClick={previous} aria-label="Previous"><SkipBack size={18} weight="fill" /></button>
      <button className="btn round lit" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={19} weight="fill" /> : <Play size={19} weight="fill" />}</button>
      <button className="btn round quiet" onClick={() => next()} aria-label="Next"><SkipForward size={18} weight="fill" /></button>
      <button className="btn round quiet" onClick={stop} aria-label="Stop and close"><X size={16} /></button>
      <Thread />
    </aside>
  );
}

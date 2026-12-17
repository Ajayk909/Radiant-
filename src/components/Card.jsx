import { memo, useRef } from 'react';
import { Check, Play, Star, Trash } from '@phosphor-icons/react';
import { tmdb } from '../api.js';
import { useApp } from '../App.jsx';

export const STATUS = { 5: 'In your library', 4: 'Partly in your library', 3: 'Downloading', 2: 'Requested' };

// One title. `shape` is "tall" (poster) or "wide" (scene). Titles you have can be played from the card.
export default memo(function Card({ item, shape = 'tall', owned = item.status === 5 || item.status === 4, note, dim = false, progress, onDelete }) {
  const { open, play } = useApp(), art = useRef(null);
  const wide = shape === 'wide', src = wide ? tmdb(item.backdrop || item.poster, 'w780') : tmdb(item.poster, 'w342');
  return (
    <article className={`card ${shape} ${dim ? 'dim' : ''}`}>
      <button className="card-hit" onClick={() => open(item, art.current)} aria-label={`${item.title}${item.year ? `, ${item.year}` : ''}`}>
        <span className="art" ref={art}>{src ? <img src={src} alt="" loading="lazy" decoding="async" draggable="false" /> : <span className="noart">{item.title}</span>}</span>
        {wide && <span className="over"><b>{item.title}</b></span>}
        {progress != null && <span className="thin"><i style={{ transform: `scaleX(${progress})` }} /></span>}
      </button>
      {owned && <span className="have" title={STATUS[item.status] || 'In your library'}><Check size={12} weight="bold" /></span>}
      {owned && <button className="card-play" onClick={() => play(item)} aria-label={`Play ${item.title}`}><Play size={20} weight="fill" /></button>}
      {onDelete && <button className="card-bin" onClick={() => onDelete(item)} aria-label={`Delete ${item.title}`} title="Delete from this PC"><Trash size={16} /></button>}
      {!wide && <div className="cap"><b>{item.title}</b><small>{note || <>{item.year}{item.rating ? <span><Star size={11} weight="fill" />{item.rating.toFixed(1)}</span> : null}</>}</small></div>}
    </article>
  );
});
export const Bones = ({ n = 8, shape = 'tall' }) => Array.from({ length: n }, (_, i) => <div key={i} className={`card bone ${shape}`} aria-hidden="true"><span className="art" /></div>);

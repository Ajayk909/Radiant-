import { useEffect, useState } from 'react';
import { tmdb } from '../api.js';
// The room: whatever artwork is in focus throws its color on the walls, like a projector.
export default function Ambient({ art }) {
  const [layers, setLayers] = useState([]);
  useEffect(() => {
    if (!art) { setLayers((l) => l.map((x) => ({ ...x, out: true }))); return undefined; }
    let live = true; const src = tmdb(art, 'w300'); const im = new Image();
    im.onload = () => live && setLayers((l) => [...l.slice(-1).map((x) => ({ ...x, out: true })), { src, id: Date.now() }]);
    im.src = src; return () => { live = false; };
  }, [art]);
  return (
    <div className="ambient" aria-hidden="true">
      {layers.map((l) => <div key={l.id} className={`amb ${l.out ? 'out' : ''}`} style={{ backgroundImage: `url("${l.src}")` }} />)}
      <div className="beam" /><div className="grain" />
    </div>
  );
}

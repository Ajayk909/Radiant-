import { useState } from 'react';
import { BLADES, bladePath } from '../lib/mark.js';
// The mark. `lit` (0 to 1) lights the blades from left to right, so it can double as a gauge.
export function Mark({ size = 40, mono = false, lit = 1, className = '', title }) {
  return (
    <svg className={`mark ${className}`} width={size} height={size * 0.56} viewBox="-272 -272 544 304" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {BLADES.map(({ k, color }, i) => (
        <path key={k} d={bladePath(k, 0, 0)} fill={mono ? 'currentColor' : color} style={{ opacity: Math.max(0.13, Math.min(1, lit * 7 - i)) }} />
      ))}
    </svg>
  );
}
// Your own picture (public/icon.gif) used as the avatar; the mark stands in if it's missing.
export function Avatar({ size = 76 }) {
  const [ok, setOk] = useState(true);
  return <div className="avatar" style={{ width: size, height: size }}>{ok ? <img src="/icon.gif" alt="" onError={() => setOk(false)} draggable="false" /> : <Mark size={size * 0.7} />}</div>;
}

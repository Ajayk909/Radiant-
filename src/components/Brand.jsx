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
// The app's logo: the smile.
export const Logo = ({ size = 40, title = '' }) => <img className="logo" src="/logo.webp" width={size} height={size} alt={title} draggable="false" />;

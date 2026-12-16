// The Radiant mark: seven blades of light fanning out from one point.
// The shader in Ident.jsx, the SVG logo and the Lottie loaders all use these numbers.
export const STEP = 24, HALF = 7.7, R0 = 62;
export const outer = (k) => 262 - 10 * k * k;
export const COLORS = { 0: '#FFCB6B', 1: '#FF9A42', 2: '#F9552E', 3: '#D81E3C' };
export const BLADES = [-3, -2, -1, 0, 1, 2, 3].map((k) => ({ k, color: COLORS[Math.abs(k)] }));
const at = (deg, r, cx, cy) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
export function corners(k, cx = 0, cy = 0, s = 1) {
  const a = k * STEP - HALF, b = k * STEP + HALF, r1 = outer(k);
  return [at(a, R0 * s, cx, cy), at(a, r1 * s, cx, cy), at(b, r1 * s, cx, cy), at(b, R0 * s, cx, cy)];
}
export function bladePath(k, cx, cy) {
  const [p, q, r, s] = corners(k, cx, cy).map((c) => c.map((n) => n.toFixed(2)).join(' '));
  return `M${p}L${q}A${outer(k)} ${outer(k)} 0 0 1 ${r}L${s}Z`;
}

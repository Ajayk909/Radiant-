// Writes the Lottie animations in public/animations from the geometry of the mark,
// so loaders and confirmations are the logo itself in motion.
import fs from 'node:fs';
import { BLADES, corners } from '../src/lib/mark.js';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1);
const ease = { i: { x: [0.2], y: [1] }, o: { x: [0.5], y: [0] } };
const keys = (list) => ({ a: 1, k: list.map(([t, s], i) => (i < list.length - 1 ? { t, s: [].concat(s), ...ease } : { t, s: [].concat(s) })) });
const still = (k) => ({ a: 0, k });
const base = (name, op, layers) => ({ v: '5.9.0', fr: 60, ip: 0, op, w: 200, h: 200, nm: name, ddd: 0, assets: [], layers: layers.map((l, ind) => ({ ddd: 0, ind: ind + 1, ty: 4, sr: 1, ao: 0, ip: 0, op, st: 0, bm: 0, ...l })) });
const tr = { ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100) };
const OX = 100, OY = 152, S = 0.5;
const blade = ({ k, color }, ks) => {
  const pts = corners(k, 0, 0, S);
  return { nm: `blade ${k}`, ks: { o: still(100), r: still(0), p: still([OX, OY, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]), ...ks },
    shapes: [{ ty: 'gr', it: [{ ty: 'sh', ks: still({ c: true, v: pts, i: pts.map(() => [0, 0]), o: pts.map(() => [0, 0]) }) }, { ty: 'fl', c: still(rgb(color)), o: still(100), r: 1 }, tr] }] };
};
fs.mkdirSync('public/animations', { recursive: true });
const save = (n, d) => fs.writeFileSync(`public/animations/${n}.json`, JSON.stringify(d));

// Loader: light sweeps across the fan and back, each blade stretching as it is lit.
save('loader', base('loader', 108, BLADES.map((b) => {
  const i = b.k + 3, up = 4 + i * 6, back = 58 + (6 - i) * 6;
  return blade(b, {
    o: keys([[0, 18], [up, 18], [up + 12, 100], [up + 26, 18], [back, 18], [back + 10, 100], [back + 14, 18], [108, 18]].filter((x, j, a) => !j || x[0] > a[j - 1][0])),
    s: keys([[0, [86, 86, 100]], [up, [86, 86, 100]], [up + 12, [104, 104, 100]], [up + 26, [86, 86, 100]], [back, [86, 86, 100]], [back + 10, [104, 104, 100]], [108, [86, 86, 100]]].filter((x, j, a) => !j || x[0] > a[j - 1][0])),
  });
})));

// Confirmation: the fan opens from a single beam, overshoots, then settles.
save('success', base('success', 70, BLADES.map((b) => blade(b, {
  r: keys([[0, -b.k * 24], [24, b.k * 3], [40, 0], [70, 0]]),
  s: keys([[0, [10, 10, 100]], [22, [118, 118, 100]], [42, [100, 100, 100]], [70, [100, 100, 100]]]),
  o: keys([[0, 0], [8, 100], [70, 100]]),
}))));
console.log('public/animations: loader, success');

// Writes the Lottie animations in public/animations: the smile logo, drawn as shapes so it can move.
import fs from 'node:fs';
const S = 90 / 362, P = (x, y) => [(x - 422) * S, (y - 432) * S], V = (x, y) => [x * S, y * S];
const ease = { i: { x: [0.3], y: [1] }, o: { x: [0.5], y: [0] } };
const keys = (list) => ({ a: 1, k: list.map(([t, s], i) => ({ t, s: [].concat(s), ...(i < list.length - 1 ? ease : {}) })) });
const still = (k) => ({ a: 0, k });
const ks = (o = {}) => ({ o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([100, 100, 100]), ...o });
const tr = { ty: 'tr', p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100) };
const path = (pts, c = true) => ({ ty: 'sh', ks: still({ c, v: pts.map((p) => p[0]), i: pts.map((p) => p[1] || [0, 0]), o: pts.map((p) => p[2] || [0, 0]) }) });
const fill = (...c) => ({ ty: 'fl', c: still([...c.map((n) => n / 255), 1]), o: still(100), r: 1 });
const ink = [8, 10, 9], K = 343 * 0.5523;
const shape = (nm, it, k = ks()) => ({ nm, ty: 4, ks: k, shapes: [{ ty: 'gr', it: [...it, tr] }] });

const disc = shape('outline', [{ ty: 'el', p: still([0, 0]), s: still([180, 180]) }, fill(...ink)]);
const mouth = shape('mouth', [path([[P(80, 418), V(0, 0), V(150, 219)], [P(765, 418), V(-150, 219), V(0, K)], [P(422, 775), V(K, 0), V(-K, 0)], [P(80, 418), V(0, K), V(0, 0)]]), fill(253, 253, 253)]);
const blue = shape('face', [path([[P(84, 385), V(0, 0), V(20, -165)], [P(422, 89), V(-165, 0), V(165, 0)], [P(760, 385), V(-20, -165), V(-140, 237)], [P(84, 385), V(140, 237), V(0, 0)]]), fill(43, 172, 226)]);
const tooth = ([a, b]) => ({ ty: 'gr', it: [path([[a], [b]], false), { ty: 'st', c: still([...ink.map((n) => n / 255), 1]), o: still(100), w: still(4.2), lc: 1, lj: 1 }, tr] });
const teeth = { nm: 'teeth', ty: 4, ks: ks(), shapes: [[P(208, 512), P(180, 682)], [P(352, 570), P(337, 772)], [P(490, 570), P(508, 772)], [P(637, 512), P(667, 678)]].map(tooth) };
const eye = (m, blink) => { // m mirrors the left eye to the right one
  const X = (x) => (m ? 849 - x : x), h = (x, y) => V(m ? -x : x, y), c = P(X(285), 340);
  return shape(m ? 'right eye' : 'left eye', [path([[P(X(203), 224), h(-10, 26)], [P(X(394), 435), undefined, h(-20, 9)], [P(X(328), 451), h(26, 0), h(-82, 0)], [P(X(180), 303), h(0, 82), h(0, -30)]]), fill(...ink)], ks({ a: still([...c, 0]), p: still([...c, 0]), s: blink }));
};
function film(name, op, head, blink) {
  const parts = [eye(false, blink), eye(true, blink), teeth, blue, mouth, disc], ind = parts.length + 1;
  const layers = [...parts.map((l, i) => ({ ddd: 0, ind: i + 1, parent: ind, sr: 1, ao: 0, ip: 0, op, st: 0, bm: 0, ...l })),
    { ddd: 0, ind, ty: 3, nm: 'head', sr: 1, ao: 0, ip: 0, op, st: 0, bm: 0, ks: ks({ p: still([100, 100, 0]), ...head }) }];
  fs.writeFileSync(`public/animations/${name}.json`, JSON.stringify({ v: '5.9.0', fr: 60, ip: 0, op, w: 200, h: 200, nm: name, ddd: 0, assets: [], layers }));
}
fs.mkdirSync('public/animations', { recursive: true });
// Waiting: it looks from side to side and blinks.
film('loader', 150, {
  r: keys([[0, 0], [30, -13], [74, 13], [112, 0], [150, 0]]),
  p: keys([[0, [100, 103, 0]], [30, [92, 97, 0]], [52, [100, 104, 0]], [74, [108, 97, 0]], [112, [100, 103, 0]], [150, [100, 103, 0]]]),
}, keys([[0, [100, 100, 100]], [112, [100, 100, 100]], [119, [100, 8, 100]], [127, [100, 100, 100]], [150, [100, 100, 100]]]));
// Done: it pops up, overshoots and winks both eyes.
film('success', 80, {
  s: keys([[0, [0, 0, 100]], [20, [112, 112, 100]], [34, [95, 95, 100]], [46, [100, 100, 100]], [80, [100, 100, 100]]]),
  r: keys([[0, -50], [22, 7], [36, -3], [48, 0], [80, 0]]),
}, keys([[0, [100, 100, 100]], [44, [100, 100, 100]], [51, [100, 10, 100]], [59, [100, 100, 100]], [80, [100, 100, 100]]]));
console.log('public/animations: loader, success');

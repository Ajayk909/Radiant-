// Best pick: scores indexer results so one clear choice stands out, with the reasons in plain words.
// It starts from sensible defaults (1080p, a good source, enough seeders, a normal size) and learns
// from what you actually download: the groups, sizes and formats you pick get a nudge up.
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(process.env.DATA_DIR || '/data', 'bestpick.json');
let db = null;
const load = async () => (db ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({})));
const save = () => fs.mkdir(path.dirname(FILE), { recursive: true }).then(() => fs.writeFile(FILE + '.tmp', JSON.stringify(db))).then(() => fs.rename(FILE + '.tmp', FILE)).catch(() => {});

// What a release name says about itself
export function features(title = '') {
  const t = String(title), low = t.toLowerCase();
  const res = /\b(2160p|4k|uhd)\b/i.test(t) ? '2160p' : /\b1080[pi]\b/i.test(t) ? '1080p' : /\b720p\b/i.test(t) ? '720p' : /\b(480p|576p|dvdrip|sd)\b/i.test(t) ? '480p' : null;
  const source = /\bremux\b/i.test(t) ? 'remux' : /\b(blu-?ray|bdrip|brrip|bd)\b/i.test(t) ? 'bluray' : /\b(web-?dl|webrip|web|amzn|nf|cr|dsnp|hmax|atvp)\b/i.test(t) ? 'web' : /\b(hdtv|tvrip)\b/i.test(t) ? 'tv' : /\b(cam|hdcam|ts|telesync|hdts|tc)\b/i.test(t) ? 'cam' : null;
  const codec = /\b(x265|h\.?265|hevc)\b/i.test(t) ? 'x265' : /\b(x264|h\.?264|avc)\b/i.test(t) ? 'x264' : /\bav1\b/i.test(t) ? 'av1' : null;
  const dual = /\b(dual[ ._-]?audio|multi[ ._-]?audio|eng(lish)?[ ._+&-]+jap(anese)?|jap(anese)?[ ._+&-]+eng(lish)?|dub(bed)?)\b/i.test(t);
  const hdr = /\b(hdr10\+?|hdr|dolby[ ._-]?vision|dv)\b/i.test(t);
  // The group: [Group] at the start (anime), or -Group at the end
  const bare = t.replace(/\.wf:\d+\/announce$/i, '').replace(/(\s*(\([^()]*\)|\[[^\]]*\]|\.(mkv|mp4|avi)))+\s*$/i, '').trim();
  let group = /^\s*\[([^\]]{2,30})\]/.exec(t)?.[1] || /-([A-Za-z0-9]{2,20}(?:-Raws)?)$/i.exec(bare)?.[1] || /\b(ToonsHub|VARYG|Erai-raws|SubsPlease|Judas|EMBER|ASW|Yameii)$/i.exec(bare)?.[1] || null;
  if (group && /^(\d{3,4}p|x26[45]|hevc|web|dl|rip|mkv|mp4|eng|multi|sub|dub)$/i.test(group)) group = null;
  return { res, source, codec, dual, hdr, group: group ? group.toLowerCase() : null, groupShown: group, low };
}

// Remember a download, so similar releases rank higher next time
export async function record(stream, title, size, episodes = 1) {
  if (!title) return;
  await load();
  const f = features(title), p = (db[stream] ??= { n: 0, res: {}, source: {}, codec: {}, group: {}, dual: 0, sizes: [] });
  p.n++;
  for (const k of ['res', 'source', 'codec']) if (f[k]) p[k][f[k]] = (p[k][f[k]] || 0) + 1;
  if (f.group) p.group[f.group] = (p.group[f.group] || 0) + 1;
  if (f.dual) p.dual++;
  const per = Number(size) / Math.max(1, episodes);
  if (per > 0) { p.sizes.push(Math.round(per / 1e6)); if (p.sizes.length > 40) p.sizes.shift(); }
  await save();
}

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const share = (m, k) => { const tot = Object.values(m || {}).reduce((a, b) => a + b, 0); return tot && k ? (m[k] || 0) / tot : 0; };

// How many episodes a placed result holds (for size per episode)
const epsIn = (r, seasons) => {
  const p = r.place;
  if (!p) return 1;
  if (p.episode != null) return Math.max(1, (p.episodeTo ?? p.episode) - p.episode + 1);
  if (p.season != null) { let n = 0; for (let s = p.season; s <= (p.seasonTo ?? p.season); s++) n += seasons?.find((x) => x.n === s)?.episodes || 12; return Math.max(1, n); }
  return 1;
};

// Typical healthy size per episode or per movie, in MB, when nothing has been learned yet
const NORMAL = { tv: [250, 3500], anime: [150, 2500], movies: [1500, 25000] };

// Score every result: the same list with `score` and `why` (the app badges the top one in each list it shows)
export async function rank(items, stream, { seasons } = {}) {
  await load();
  const p = db[stream] || { n: 0 }, learned = p.n >= 3, want = median(p.sizes || []);
  const out = items.map((r) => {
    const f = features(r.title), why = [];
    let s = 0;
    const seed = r.seeders || 0;
    s += Math.min(4, Math.log10(seed + 1) * 1.6);
    if (seed >= 50) why.push(`${seed} seeders`); else if (seed < 3) s -= 3;
    // Picture
    const resPts = { '2160p': 1.2, '1080p': 2, '720p': 1, '480p': -1 }[f.res] ?? 0;
    s += resPts + (learned ? share(p.res, f.res) * 2 : 0);
    if (f.res === '1080p' || (learned && share(p.res, f.res) > 0.5)) why.push(f.res);
    const srcPts = { bluray: 1.4, web: 1.2, remux: 0.6, tv: 0, cam: -6 }[f.source] ?? 0;
    s += srcPts + (learned ? share(p.source, f.source) * 1.5 : 0);
    if (f.source === 'bluray') why.push('Blu-ray'); else if (f.source === 'web') why.push('Web'); else if (f.source === 'cam') why.push('Cam copy');
    if (f.codec === 'x265') { s += 0.4 + (learned ? share(p.codec, 'x265') : 0); why.push('Small file (x265)'); }
    // Sound: anime viewers often want both languages
    if (stream === 'anime' && f.dual) { s += 0.8 + (learned ? (p.dual / p.n) * 2 : 0); why.push('Dual audio'); }
    // Groups you've downloaded from before
    if (f.group && p.group?.[f.group]) { s += Math.min(2.5, 1 + p.group[f.group] * 0.5); why.push(`You've used ${f.groupShown}`); }
    // Size per episode (or per movie): learned, or a sensible range
    const per = r.size ? r.size / 1e6 / epsIn(r, seasons) : null;
    if (per) {
      if (want) { const ratio = per / want; if (ratio > 0.5 && ratio < 2) { s += 1.2; why.push('Your usual size'); } else if (ratio > 4 || ratio < 0.2) s -= 1.2; }
      else { const [lo, hi] = NORMAL[stream] || [0, Infinity]; if (per < lo * 0.4) s -= 1.5; else if (per > hi * 2) s -= 1; }
    }
    if (r.trust === 'low') s -= 5;
    if (/\b(sample|trailer|password|\.exe|\.scr)\b/.test(f.low)) s -= 8;
    return { ...r, score: Math.round(s * 10) / 10, why: why.slice(0, 4) };
  });
  return out;
}

export const prefs = async (stream) => { await load(); return db[stream] || null; };
export async function forget() { db = {}; await save(); }

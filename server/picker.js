// "Pick episodes": see a batch or season pack as seasons and episodes, download only what you tick,
// and file each episode in the right season through Sonarr.
// The file list is read without downloading anything: a .torrent is read directly, and a magnet link is
// added to qBittorrent with "stop when the file list arrives" and every file set to "don't download".
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA, 'picks.json');
const CATEGORY = 'radiant-picks', SAVE = '/data/torrents/tv/picks';
const VIDEO = /\.(mkv|mp4|m4v|avi|webm|ts|m2ts|wmv)$/i;
const EXTRA = /\b(NC ?OP|NC ?ED|creditless|OP ?\d{0,2}|ED ?\d{0,2}|PV ?\d*|preview|trailer|teaser|CM ?\d*|menu|bonus|extras?|featurette|interview|making of|sample)\b/i;
const EXTRA_DIR = /(^|\/)(extras?|bonus|specials? features?|nc ?op|nc ?ed|scans|fonts?|attachments?|menus?|cds?|ost)(\/|$)/i;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const pad = (n) => String(n).padStart(2, '0');

// ---- A small bencode reader: the file list and the info hash of a .torrent ----
export function readTorrent(buf) {
  let i = 0, infoStart = -1, infoEnd = -1;
  const str = () => { const c = buf.indexOf(58, i); const n = Number(buf.toString('latin1', i, c)); i = c + 1; const s = buf.subarray(i, i + n); i += n; return s; };
  function val(depth = 0) {
    const c = buf[i];
    if (c === 0x69) { const e = buf.indexOf(0x65, i); const n = Number(buf.toString('latin1', i + 1, e)); i = e + 1; return n; }
    if (c === 0x6c) { i++; const a = []; while (buf[i] !== 0x65) a.push(val(depth + 1)); i++; return a; }
    if (c === 0x64) {
      i++; const o = {};
      while (buf[i] !== 0x65) { const k = str().toString('utf8'); if (depth === 0 && k === 'info') infoStart = i; o[k] = val(depth + 1); if (depth === 0 && k === 'info') infoEnd = i; }
      i++; return o;
    }
    if (c >= 0x30 && c <= 0x39) return str();
    throw new Error('Not a torrent file.');
  }
  const t = val();
  if (!t.info || infoStart < 0) throw new Error('Not a torrent file.');
  const hash = crypto.createHash('sha1').update(buf.subarray(infoStart, infoEnd)).digest('hex');
  const name = (t.info['name.utf-8'] || t.info.name || Buffer.from('')).toString('utf8');
  const files = t.info.files
    ? t.info.files.map((f, index) => ({ index, name: [name, ...(f['path.utf-8'] || f.path).map((p) => p.toString('utf8'))].join('/'), size: f.length }))
    : [{ index: 0, name, size: t.info.length }];
  return { hash, name, files };
}
const hashOfMagnet = (m) => {
  const x = String(m).match(/xt=urn:btih:([a-z0-9]+)/i)?.[1];
  if (!x) return null;
  if (x.length === 40) return x.toLowerCase();
  // base32 -> hex
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of x.toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  return bits.match(/.{8}/g).map((b) => parseInt(b, 2).toString(16).padStart(2, '0')).join('').slice(0, 40);
};

// ---- Names to seasons and episodes when Sonarr doesn't know the series ----
export function guess(file) {
  const base = path.posix.basename(file).replace(/\.[^.]+$/, ''), clean = base.replace(/[._]/g, ' ').replace(/\[[^\]]*\]|\([^)]*(?:p|bit|x26[45]|hevc|aac|flac)[^)]*\)/gi, ' ');
  const extra = EXTRA.test(clean) && !/\bS\d+E\d+\b/i.test(clean) || EXTRA_DIR.test(file);
  let m;
  if ((m = clean.match(/\bS(\d{1,2})\s?E(\d{1,4})(?:\s?(?:-\s?E?|E)(\d{1,4})(?![\dpi]))?/i))) return { season: +m[1], episodes: range(+m[2], m[3] ? +m[3] : +m[2]), extra };
  if ((m = clean.match(/\b(\d{1,2})x(\d{2,3})\b/))) return { season: +m[1], episodes: [+m[2]], extra };
  if ((m = clean.match(/\b(OVA|OAD|ONA|SP|Special|Specials)\s?(\d{1,3})?\b/i))) return { season: 0, episodes: m[2] ? [+m[2]] : [], special: true, extra };
  const season = +(clean.match(/\b(?:S|Season\s?)(\d{1,2})\b/i)?.[1] || file.match(/Season\s?(\d{1,2})/i)?.[1] || 0) || null;
  if ((m = clean.match(/(?:^|\s-\s|\s|#|E|Ep\s?)(\d{1,4})(?:v\d)?(?=\s|$|\s?\[|\s-)/))) {
    const n = +m[1];
    if (!(n >= 1900 && n <= 2100) && !new RegExp(`(?:^|\\D)${n}[pi]\\b`, 'i').test(base)) return { season, absolute: n, episodes: [n], extra };
  }
  return { season, episodes: [], extra: true };
}
const range = (a, b) => Array.from({ length: Math.max(1, Math.min(b - a + 1, 200)) }, (_, k) => a + k);

export default function picker({ call, qbit, ensureRoom, ensureTracked, notify, refresh, log = console.log }) {
  let db = null;
  const load = async () => (db ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ picks: [] })));
  const save = async () => { await fs.mkdir(DATA, { recursive: true }); await fs.writeFile(FILE, JSON.stringify(db)); };
  const S = (p, o) => call('sonarr', '/api/v3' + p, o);
  const find = async (id) => { await load(); const p = db.picks.find((x) => x.id === id); if (!p) throw fail(404, 'That pick is gone. Start again from the release.'); return p; };

  async function category() {
    await qbit('/api/v2/torrents/createCategory', { method: 'POST', form: { category: CATEGORY, savePath: SAVE } }).catch(() => {});
  }

  // 1. Add the torrent without downloading its content
  async function start({ torrent, magnet, title, tmdbId, stream }) {
    await category();
    if (tmdbId) await ensureTracked('tv', tmdbId, stream === 'anime').catch((e) => log('picker track:', e.message));
    const pick = { id: crypto.randomBytes(5).toString('hex'), title: String(title || '').slice(0, 200), tmdbId: Number(tmdbId) || null, stream, created: Date.now(), state: 'listing' };
    if (torrent) {
      const t = readTorrent(torrent);
      Object.assign(pick, { hash: t.hash, name: t.name, files: t.files });
      const fd = new FormData();
      fd.append('torrents', new Blob([torrent], { type: 'application/x-bittorrent' }), 'pick.torrent');
      fd.append('category', CATEGORY); fd.append('tags', 'radiant-picker'); fd.append('stopped', 'true'); fd.append('paused', 'true');
      await qbit('/api/v2/torrents/add', { method: 'POST', form: fd });
    } else if (magnet) {
      pick.hash = hashOfMagnet(magnet);
      if (!pick.hash) throw fail(400, "That magnet link doesn't name a torrent.");
      // Fetches only the file list, then stops by itself
      await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: magnet, category: CATEGORY, tags: 'radiant-picker', stopCondition: 'MetadataReceived' } });
    } else throw fail(400, 'This release has no download link.');
    await load(); db.picks = db.picks.filter((x) => x.hash !== pick.hash); db.picks.unshift(pick); await save();
    // Make sure nothing downloads before you choose
    await zero(pick.hash).catch(() => {});
    return { id: pick.id };
  }
  async function zero(hash) {
    const files = await qbit(`/api/v2/torrents/files?hash=${hash}`).catch(() => []);
    if (files.length) await qbit('/api/v2/torrents/filePrio', { method: 'POST', form: { hash, id: files.map((f, i) => f.index ?? i).join('|'), priority: '0' } });
    return files;
  }

  // 2. Files -> seasons and episodes
  async function parseOne(name, seriesId) {
    const base = path.posix.basename(name);
    const own = guess(name);
    try {
      const r = await S(`/parse?title=${encodeURIComponent(base)}`);
      const eps = (r.episodes || []).filter((e) => !seriesId || e.seriesId === seriesId);
      if (r.series && eps.length) return { seriesId: r.series.id, seriesTitle: r.series.title, episodeIds: eps.map((e) => e.id), season: eps[0].seasonNumber, episodes: eps.map((e) => e.episodeNumber), absolute: eps[0].absoluteEpisodeNumber || null, extra: own.extra && !eps.length, by: 'sonarr' };
    } catch { /* Sonarr can't read it; use the name */ }
    return { ...own, by: 'name' };
  }
  // Matching runs once per pick, in the background, so a 1,000-episode batch can't hold up the request
  const jobs = new Map();
  async function match(p) {
    let seriesId = null, eps = [];
    if (p.tmdbId) { const all = await S('/series').catch(() => []); seriesId = all.find((s) => s.tmdbId === p.tmdbId)?.id || null; }
    // A series Sonarr has only just added has no episode list until its first refresh: give it up to 30 seconds
    for (let k = 0; seriesId && k < 10; k++) { eps = await S(`/episode?seriesId=${seriesId}`).catch(() => []); if (eps.length) break; await new Promise((r) => setTimeout(r, 3000)); }
    const vids = p.files.filter((f) => VIDEO.test(f.name));
    if (!vids.length) {
      // Nothing to pick: say why instead of an empty list, and drop the paused torrent
      p.state = 'failed'; p.error = 'This release has no video files (it looks like books, music or a game). Pick another release.';
      await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.hash, deleteFiles: 'true' } }).catch(() => {});
      p.parsed = []; await save(); return;
    }
    p.matching = { done: 0, total: vids.length };
    // 1. The file name, read here: instant, and right for nearly every batch
    const out = vids.map((f) => ({ index: f.index, name: f.name, size: f.size, ...guess(f.name), by: 'name' }));
    const bySE = (season, n) => eps.find((x) => x.seasonNumber === season && x.episodeNumber === n);
    // An arc that Sonarr keeps as its own season ("Bleach Thousand-Year Blood War" is season 17): when the release
    // or a file's folder names it, a bare "27" means that season's episode 27, not the show's 27th episode
    const flat = (x) => String(x || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const ser = seriesId ? await S(`/series/${seriesId}`).catch(() => null) : null, own = flat(ser?.title).replace(/ \d{4}$/, '');
    const alts = (ser?.alternateTitles || [])
      .map((a) => ({ name: flat(a.title), season: a.sceneSeasonNumber ?? a.seasonNumber })).filter((a) => a.season > 1 && a.name.length >= 6 && a.name !== own)
      .sort((a, b) => b.name.length - a.name.length);
    const arcOf = (text) => { const t = ` ${flat(text)} `; return alts.find((a) => t.includes(` ${a.name} `))?.season || null; };
    const arcAll = arcOf(p.title);
    const fit = (f) => {
      if (!seriesId || f.extra) return false;
      let hit = [];
      const arc = arcOf(f.name) || arcAll;
      if (f.absolute && arc && (!f.season || f.season === arc)) {
        // Inside the arc: its own count first; a number past the arc's end is the show's overall count
        const e = bySE(arc, f.absolute) || eps.find((x) => x.seasonNumber === arc && x.absoluteEpisodeNumber === f.absolute);
        if (e) hit = [e];
      } else if (f.absolute) { const e = eps.find((x) => x.absoluteEpisodeNumber === f.absolute) || (f.season ? bySE(f.season, f.absolute) : null) || (!f.season ? bySE(1, f.absolute) : null); if (e) hit = [e]; }
      else if (f.season != null && f.episodes?.length) hit = f.episodes.map((n) => bySE(f.season, n)).filter(Boolean);
      if (!hit.length) return false;
      Object.assign(f, { seriesId, episodeIds: hit.map((e) => e.id), season: hit[0].seasonNumber, episodes: hit.map((e) => e.episodeNumber), by: 'numbering' });
      return true;
    };
    const unsure = [];
    for (const f of out) { if (!fit(f) && !f.extra) unsure.push(f); else p.matching.done++; }
    // 2. Sonarr's parser only for names that didn't fit, eight at a time, at most 150 of them
    const ask = unsure.slice(0, 150);
    for (let k = 0; k < ask.length; k += 8) {
      await Promise.all(ask.slice(k, k + 8).map(async (f) => {
        const r = await parseOne(f.name, seriesId);
        if (r.by === 'sonarr') Object.assign(f, r);
        p.matching.done++;
      }));
    }
    p.matching.done = p.matching.total;
    seriesId ||= out.find((x) => x.seriesId)?.seriesId || null;
    p.parsed = out; p.seriesId = seriesId; p.state = p.state === 'listing' ? 'choosing' : p.state; delete p.matching;
    await save();
  }
  async function view(id) {
    const p = await find(id);
    if (!p.files?.length) {
      const files = await qbit(`/api/v2/torrents/files?hash=${p.hash}`).catch(() => []);
      if (!files.length) {
        // A magnet nobody shares never sends its file list: stop waiting after 90 seconds
        if (Date.now() - p.created > 90000) {
          p.state = 'failed'; p.error = "Nobody is sharing this release right now, so its file list couldn't be read. Pick one with more seeders.";
          await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.hash, deleteFiles: 'true' } }).catch(() => {});
          p.parsed = []; await save(); return describe(p);
        }
        return { id, state: 'listing', title: p.title, since: p.created, slow: Date.now() - p.created > 30000 };
      }
      p.files = files.map((f, i) => ({ index: f.index ?? i, name: f.name, size: f.size }));
      await zero(p.hash).catch(() => {}); await save();
    }
    if (!p.parsed) {
      if (!jobs.has(p.id)) jobs.set(p.id, match(p).catch((e) => { log('picker match:', e.message); p.matchError = e.message; }).finally(() => jobs.delete(p.id)));
      if (!p.parsed) return { id, state: 'matching', title: p.title, files: p.files.length, done: p.matching?.done || 0, total: p.matching?.total || 0, error: p.matchError || null };
    }
    return describe(p);
  }
  async function describe(p) {
    const series = p.seriesId ? await S(`/series/${p.seriesId}`).catch(() => null) : null;
    const eps = p.seriesId ? await S(`/episode?seriesId=${p.seriesId}&includeImages=true`).catch(() => []) : [];
    const byId = new Map(eps.map((e) => [e.id, e]));
    const stills = p.tmdbId ? await stillsFor(p.tmdbId, [...new Set(p.parsed.map((f) => f.season).filter((s) => s != null))]) : {};
    const seasons = new Map();
    for (const f of p.parsed) {
      const key = f.extra ? 'extras' : f.season ?? 'unknown';
      if (!seasons.has(key)) seasons.set(key, []);
      const e = f.episodeIds?.length ? byId.get(f.episodeIds[0]) : null;
      seasons.get(key).push({
        index: f.index, file: path.posix.basename(f.name), size: f.size, season: f.season, episodes: f.episodes || [], absolute: f.absolute || e?.absoluteEpisodeNumber || null,
        title: e?.title || null, have: !!e?.hasFile, aired: e?.airDateUtc || null, extra: !!f.extra, matched: !!f.episodeIds?.length,
        image: e?.images?.find((i) => i.coverType === 'screenshot')?.remoteUrl || stills[`${f.season}x${f.episodes?.[0]}`] || null,
      });
    }
    const order = (k) => (k === 'extras' ? 1e4 : k === 'unknown' ? 1e3 : k === 0 ? 500 : Number(k));
    return {
      id: p.id, state: p.state, title: p.title, name: p.name, error: p.error || null, series: series ? { id: series.id, title: series.title, poster: series.images?.find((i) => i.coverType === 'poster')?.remoteUrl || null } : null,
      seasons: [...seasons.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([k, files]) => ({ key: String(k), label: k === 'extras' ? 'Extras' : k === 'unknown' ? 'Not sure where these go' : k === 0 ? 'Specials and OVAs' : `Season ${k}`, files: files.sort((a, b) => (a.episodes[0] || 0) - (b.episodes[0] || 0) || a.file.localeCompare(b.file)) })),
      chosen: p.chosen || [], progress: p.progress ?? null, imported: p.imported || [],
    };
  }
  const stillCache = new Map();
  async function stillsFor(tmdbId, seasons) {
    const out = {};
    for (const s of seasons) {
      const k = `${tmdbId}:${s}`;
      if (!stillCache.has(k)) stillCache.set(k, await call('seerr', `/api/v1/tv/${tmdbId}/season/${s}`).catch(() => null));
      for (const e of stillCache.get(k)?.episodes || []) if (e.stillPath) out[`${s}x${e.episodeNumber}`] = `https://image.tmdb.org/t/p/w300${e.stillPath}`;
    }
    return out;
  }

  // 3. Download only the ticked files
  async function download(id, indexes) {
    const p = await find(id);
    if (!p.parsed) throw fail(409, 'The file list is still loading.');
    const want = new Set((Array.isArray(indexes) ? indexes : []).map(Number).filter((n) => p.parsed.some((f) => f.index === n)));
    if (!want.size) throw fail(400, 'Tick at least one episode.');
    const bytes = p.parsed.filter((f) => want.has(f.index)).reduce((a, f) => a + f.size, 0);
    await ensureRoom(bytes);
    const all = await zero(p.hash);
    if (!all.length) throw fail(409, "qBittorrent doesn't have the file list yet. Try again in a moment.");
    await qbit('/api/v2/torrents/filePrio', { method: 'POST', form: { hash: p.hash, id: [...want].join('|'), priority: '1' } });
    await qbit('/api/v2/torrents/start', { method: 'POST', form: { hashes: p.hash } }).catch(() => qbit('/api/v2/torrents/resume', { method: 'POST', form: { hashes: p.hash } }));
    p.chosen = [...want]; p.state = 'downloading'; p.bytes = bytes; p.started = Date.now(); await save();
    return describe(p);
  }

  // 4. Finished: import each episode into its series and season, then tidy up
  async function importPick(p) {
    const [t] = await qbit(`/api/v2/torrents/info?hashes=${p.hash}`);
    if (!t) throw new Error('The download is gone from qBittorrent.');
    const root = t.save_path.replace(/\/$/, '');
    const chosen = p.parsed.filter((f) => p.chosen.includes(f.index));
    const files = [], skipped = [];
    for (const f of chosen) {
      if (!f.seriesId || !f.episodeIds?.length) { skipped.push(path.posix.basename(f.name)); continue; }
      const full = `${root}/${f.name}`;
      const [mi] = await S(`/manualimport?folder=${encodeURIComponent(path.posix.dirname(full))}&seriesId=${f.seriesId}&filterExistingFiles=false`).then((xs) => xs.filter((x) => x.path === full)).catch(() => []);
      files.push({ path: full, seriesId: f.seriesId, episodeIds: f.episodeIds, quality: mi?.quality, languages: mi?.languages || [{ id: 1, name: 'English' }], releaseGroup: mi?.releaseGroup || '', downloadId: p.hash.toUpperCase() });
    }
    if (files.length) {
      const cmd = await S('/command', { method: 'POST', body: { name: 'ManualImport', files, importMode: 'copy' } });
      for (let k = 0; k < 60; k++) {
        const c = await S(`/command/${cmd.id}`).catch(() => null);
        if (c?.status === 'completed') break;
        if (c?.status === 'failed') throw new Error(c.message || 'Sonarr could not import the episodes.');
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    p.imported = files.map((f) => path.posix.basename(f.path)); p.skipped = skipped;
    await refresh().catch((e) => log('picker refresh:', e.message));
    // The library copies are hard links, so the download and its unpicked leftovers can go
    await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.hash, deleteFiles: 'true' } }).catch(() => {});
    p.state = 'done'; p.done = Date.now();
    notify({ title: 'Episodes filed', message: `${files.length} episode${files.length === 1 ? '' : 's'} of ${p.title || p.name} are in your library.${skipped.length ? ` ${skipped.length} couldn't be matched and were left out.` : ''}`, tags: ['tv'], kind: 'download' });
  }

  async function tick() {
    await load();
    let changed = false;
    for (const p of db.picks) {
      if (p.state === 'downloading') {
        const files = await qbit(`/api/v2/torrents/files?hash=${p.hash}`).catch(() => null);
        if (!files) continue;
        const mine = files.filter((f, i) => p.chosen.includes(f.index ?? i));
        const got = mine.reduce((a, f) => a + f.size * f.progress, 0), all = mine.reduce((a, f) => a + f.size, 0);
        p.progress = all ? got / all : 0; changed = true;
        if (mine.length && mine.every((f) => f.progress >= 1)) {
          p.state = 'importing'; await save();
          await importPick(p).catch((e) => { p.state = 'failed'; p.error = e.message; log('picker import:', e.message); });
        }
      } else if (['listing', 'choosing'].includes(p.state) && Date.now() - p.created > 2 * 3600e3) {
        // Never chosen: the paused leftover goes
        await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.hash, deleteFiles: 'true' } }).catch(() => {});
        p.state = 'expired'; changed = true;
      }
    }
    const before = db.picks.length;
    db.picks = db.picks.filter((p) => !(['done', 'expired', 'cancelled'].includes(p.state) && Date.now() - (p.done || p.created) > 7 * 864e5));
    if (changed || before !== db.picks.length) await save();
  }
  async function cancel(id) {
    const p = await find(id);
    await qbit('/api/v2/torrents/delete', { method: 'POST', form: { hashes: p.hash, deleteFiles: 'true' } }).catch(() => {});
    p.state = 'cancelled'; p.done = Date.now(); await save();
    return { ok: true };
  }
  async function list() { await load(); return db.picks.filter((p) => !['expired', 'cancelled'].includes(p.state)).map((p) => ({ id: p.id, title: p.title || p.name, state: p.state, progress: p.progress ?? null, files: p.chosen?.length || 0, error: p.error || null, done: p.done || null })); }

  let timer = null;
  const begin = () => { if (!timer) timer = setInterval(() => tick().catch((e) => log('picker:', e.message)), 30000); };
  return { start, view, download, cancel, list, begin, tick };
}

// A release is worth picking from when it's a batch or a season pack
export const isPack = (title) => {
  const raw = String(title || '');
  // One file ("... - 01 (1080p) [ABCD1234].mkv") is never a pack
  if (/\.(mkv|mp4|avi|m4v|ts|webm)\s*$/i.test(raw)) return false;
  const t = raw.replace(/[._]/g, ' ');
  if (/\bS\d{1,2}\s?E\d{1,4}\b(?!\s?-\s?E?\d)/i.test(t) && !/\bE\d{1,4}\s?-\s?E?\d{1,4}\b/i.test(t)) return false;
  // SubsPlease style "Show S2 - 01": one episode, unless a range follows
  if (/\bS\d{1,2}\s-\s\d{1,4}(v\d)?\b(?!\s?[-~]\s?\d)/i.test(t)) return false;
  return /\b(batch|complete|season\s?\d+|S\d{1,2}(?!\s?E\d)|S\d{1,2}\s?-\s?S?\d{1,2}|\d{1,4}\s?[-~]\s?\d{1,4}(?!p)|vol(ume)?s?\s?\d|BD\s?box|\d{1,3}\s?eps?)\b/i.test(t);
};

// Books, comics and light novels show up in anime and TV searches; they have no episodes
export const isBook = (title) => /巻|\b(epub|pdf|cbz|cbr|azw3|mobi|manga|light\s?novels?|artbook|scans?)\b/i.test(String(title || ''));

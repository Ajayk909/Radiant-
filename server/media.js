// Finds and streams your media. The folder is mounted read-only, except the book and audiobook folders (so Delete can remove one book; see drop.js).
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';

const ROOT = path.resolve(process.env.MEDIA_DIR || '/media');
export const VIDEO = /\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts|wmv|mpg|mpeg)$/i;
export const AUDIO = /\.(mp3|flac|m4a|m4b|aac|ogg|opus|wav|wma|aif|aiff)$/i;
const IMAGE = /\.(jpe?g|png|webp)$/i;
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Radarr, Sonarr and qBittorrent call the folder /data. Everything here uses paths relative to it.
export const toRel = (p) => String(p || '').replace(/^\/data\/+/, '');

export async function locate(rel, kinds = [VIDEO, AUDIO]) {
  const missing = fail(404, "That file isn't there any more.");
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) throw fail(400, 'Bad file.');
  const root = await fs.realpath(ROOT).catch(() => { throw fail(503, "Radiant can't see your media folder. Check the radiant volumes in docker-compose.addons.yml."); });
  const full = await fs.realpath(path.resolve(root, rel)).catch(() => { throw missing; });
  if (!full.startsWith(root + path.sep) || !kinds.some((k) => k.test(full))) throw fail(400, 'Bad file.');
  return full;
}

async function walk(rel, test, out = [], depth = 0) {
  if (depth > 6 || out.length > 5000) return out;
  const list = await fs.readdir(path.join(ROOT, rel), { withFileTypes: true }).catch(() => []);
  for (const e of list) {
    if (e.name.startsWith('.')) continue;
    const r = path.posix.join(rel, e.name);
    if (e.isDirectory()) await walk(r, test, out, depth + 1);
    else if (test.test(e.name)) out.push(r);
  }
  return out;
}

const sized = async (rel) => ({ file: rel, name: path.posix.basename(rel), size: (await fs.stat(path.join(ROOT, rel)).catch(() => null))?.size || 0 });

// What can be played in a finished download: the videos, or the audio if there are none.
export async function playable(rel) {
  if (VIDEO.test(rel) || AUDIO.test(rel)) return [await sized(rel)];
  const all = await walk(rel, { test: (n) => VIDEO.test(n) || AUDIO.test(n) });
  const videos = all.filter((f) => VIDEO.test(f));
  let files = await Promise.all((videos.length ? videos : all).map(sized));
  const biggest = Math.max(0, ...files.map((f) => f.size));
  files = files.filter((f) => !(/\bsample\b/i.test(f.name) && f.size < biggest / 4));
  return files.sort((a, b) => natural.compare(a.file, b.file));
}

const TYPE = { '.m4b': 'audio/mp4', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.opus': 'audio/ogg', '.mkv': 'video/x-matroska', '.m4v': 'video/mp4' };
// Two names for one file (a download and its library copy) share this id.
export async function fileId(rel) {
  const s = await locate(rel).then((f) => fs.stat(f, { bigint: true })).catch(() => null);
  return s && s.ino ? `${s.dev}:${s.ino}` : null;
}

export async function stream(req, res) {
  const full = await locate(req.query.file);
  const type = TYPE[path.extname(full).toLowerCase()];
  if (type) res.type(type);
  res.sendFile(full, { dotfiles: 'allow', cacheControl: false, headers: { 'Cache-Control': 'private, no-cache' } }, (e) => { if (e && !res.headersSent) res.status(e.status || 500).end(); });
}

// ---- Audio shelf ----
const tags = new Map(); // file -> { stamp, data }
async function readTags(rel) {
  const full = path.join(ROOT, rel);
  const s = await fs.stat(full).catch(() => null);
  if (!s) return null;
  const stamp = `${s.size}:${s.mtimeMs}`, had = tags.get(rel);
  if (had?.stamp === stamp) return had.data;
  let c = {}, f = {};
  try { const m = await parseFile(full, { skipCovers: false }); c = m.common; f = m.format; } catch { /* unreadable tags: the file name will do */ }
  const data = {
    file: rel, size: s.size, added: s.mtimeMs, title: c.title || path.posix.basename(rel).replace(/\.[^.]+$/, '').replace(/^\d{1,3}[\s._-]+/, '').replace(/[._]/g, ' '),
    artist: c.artist || null, albumArtist: c.albumartist || null, album: c.album || null, year: c.year || null,
    disc: c.disk?.no || 1, n: c.track?.no || null, duration: f.duration || null, embedded: !!c.picture?.length,
  };
  tags.set(rel, { stamp, data });
  return data;
}
export async function shelf(kind) {
  // An audiobook grabbed under Books (an .m4b in the books folder) belongs here too
  const extra = kind === 'audiobooks' ? [walk('torrents/books', AUDIO), walk('media/books', AUDIO)] : [];
  const files = (await Promise.all([walk(`torrents/${kind}`, AUDIO), walk(`media/${kind}`, AUDIO), ...extra])).flat();
  const read = [];
  for (let i = 0; i < files.length; i += 8) read.push(...await Promise.all(files.slice(i, i + 8).map(readTags)));
  const groups = new Map();
  for (const t of read.filter(Boolean)) {
    const dir = path.posix.dirname(t.file), key = t.album ? `${t.album}|${t.albumArtist || dir}` : dir;
    if (!groups.has(key)) groups.set(key, { dir, tracks: [] });
    groups.get(key).tracks.push(t);
  }
  const albums = await Promise.all([...groups].map(async ([id, { dir, tracks }]) => {
    tracks.sort((a, b) => a.disc - b.disc || (a.n || 0) - (b.n || 0) || natural.compare(a.file, b.file));
    const t = tracks[0], artists = new Set(tracks.map((x) => x.artist).filter(Boolean));
    const pics = (await fs.readdir(path.join(ROOT, dir)).catch(() => [])).filter((n) => IMAGE.test(n));
    const pic = pics.find((n) => /^(cover|folder|front|album)/i.test(n)) || pics[0];
    const art = pic ? path.posix.join(dir, pic) : tracks.find((x) => x.embedded)?.file || null;
    return {
      id, kind, title: t.album || path.posix.basename(dir).replace(/[._]/g, ' '), artist: t.albumArtist || (artists.size > 1 ? 'Various artists' : [...artists][0]) || null, year: t.year,
      cover: art ? `/api/audio/cover?file=${encodeURIComponent(art)}` : null, added: Math.max(...tracks.map((x) => x.added)),
      tracks: tracks.map(({ file, title, artist, duration, size }) => ({ file, title, artist, duration, size })),
    };
  }));
  return albums.sort((a, b) => b.added - a.added);
}
export async function cover(req, res) {
  const full = await locate(req.query.file, [IMAGE, AUDIO]);
  res.set('Cache-Control', 'private, max-age=86400');
  if (IMAGE.test(full)) return res.sendFile(full, { dotfiles: 'allow', cacheControl: false });
  const p = (await parseFile(full, { duration: false })).common.picture?.[0];
  if (!p || !/^image\/(jpe?g|png|webp|gif)$/i.test(p.format)) throw fail(404, 'No cover.');
  return res.type(p.format).send(Buffer.from(p.data));
}
export async function sizeOf(rel) {
  const files = await walk(rel, /./);
  return (await Promise.all(files.map(sized))).reduce((a, f) => a + f.size, 0);
}
export async function drive() {
  const s = await fs.statfs(ROOT);
  return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
}

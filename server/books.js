// Books: EPUB, PDF and comic (CBZ) files under /media/torrents/books and /media/media/books.
// Reads titles, authors, subjects and covers straight from the files (an EPUB or CBZ is a ZIP), so no other app is needed.
// The folder is read-only to Radiant: nothing here changes a file.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const ROOT = path.resolve(process.env.MEDIA_DIR || '/media');
const inflate = promisify(zlib.inflateRaw);
export const BOOK = /\.(epub|pdf|cbz|mobi|azw3?|cbr|djvu)$/i;
export const READABLE = /\.(epub|pdf|cbz)$/i; // the rest can only be saved, not read in the browser
const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const fail = (status, msg) => Object.assign(new Error(msg), { status });

// ---- A small ZIP reader: the central directory, then one entry at a time ----
async function zipIndex(full) {
  const fh = await fs.open(full, 'r');
  try {
    const { size } = await fh.stat();
    const tail = Math.min(size, 66000), buf = Buffer.alloc(tail);
    await fh.read(buf, 0, tail, size - tail);
    let eocd = -1;
    for (let i = tail - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw fail(415, "That file isn't a readable book.");
    const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
    if (cdOff === 0xffffffff || cdOff + cdSize > size) throw fail(415, 'That book is too large to open here.');
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOff);
    const entries = [];
    for (let p = 0, n = 0; n < count && p + 46 <= cd.length; n++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p + 10), csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32), off = cd.readUInt32LE(p + 42);
      entries.push({ name: cd.toString('utf8', p + 46, p + 46 + nlen), method, csize, usize, off });
      p += 46 + nlen + xlen + clen;
    }
    return entries;
  } finally { await fh.close(); }
}
async function zipRead(full, e, max = 40e6) {
  if (e.usize > max) throw fail(413, 'That page is too large.');
  const fh = await fs.open(full, 'r');
  try {
    const head = Buffer.alloc(30);
    await fh.read(head, 0, 30, e.off);
    const start = e.off + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), data = Buffer.alloc(e.csize);
    await fh.read(data, 0, e.csize, start);
    if (e.method === 0) return data;
    if (e.method === 8) return inflate(data);
    throw fail(415, 'That book uses a packing Radiant can\'t read.');
  } finally { await fh.close(); }
}

// ---- Finding files ----
export async function locateBook(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) throw fail(400, 'Bad file.');
  const root = await fs.realpath(ROOT);
  const full = await fs.realpath(path.resolve(root, rel)).catch(() => { throw fail(404, "That book isn't there any more."); });
  if (!full.startsWith(root + path.sep) || !BOOK.test(full)) throw fail(400, 'Bad file.');
  return full;
}
async function walk(rel, out = [], depth = 0) {
  if (depth > 6 || out.length > 5000) return out;
  for (const e of await fs.readdir(path.join(ROOT, rel), { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith('.')) continue;
    const r = path.posix.join(rel, e.name);
    if (e.isDirectory()) await walk(r, out, depth + 1);
    else if (BOOK.test(e.name)) out.push(r);
  }
  return out;
}

// ---- What a book is about ----
// Shelves: a book's subjects (from the EPUB) are folded into a handful of readable groups
const SHELVES = [
  ['Manhwa & webtoons', /manhwa|webtoon|korean comic/i], ['Manga', /manga/i], ['Light novels', /light novel/i], ['Comics', /comic|graphic novel/i], ['Fantasy', /fantasy|magic|dragons?/i], ['Science fiction', /science fiction|sci-?fi|space opera|dystop|cyberpunk/i],
  ['Mystery & thriller', /myster|thriller|crime|detective|suspense|noir/i], ['Romance', /romance|love stor/i], ['Horror', /horror|ghost|supernatural/i],
  ['Young adult', /young adult|juvenile|teen|children/i], ['History', /histor|war\b|military/i], ['Biography & memoir', /biograph|memoir|autobiograph/i],
  ['Self-help', /self-help|self help|personal growth|motivation|psycholog|productivity|habit/i], ['Business & money', /business|econom|financ|invest|money|management|leadership/i],
  ['Science & tech', /science|physics|biolog|math|comput|programming|technolog|engineering/i], ['Philosophy & religion', /philosoph|religio|spiritual|theolog/i],
  ['Poetry', /poetry|poems/i], ['Fiction', /fiction|novel|literature|classics?/i],
];
// The subjects first; then the file's own name and folder (where "manhwa" or "manga" often is); a CBZ with neither is a comic
export const shelfOf = (subjects, kind, where = '') => {
  const s = (subjects || []).join(' | ');
  return SHELVES.find(([, re]) => re.test(s))?.[0]
    || [['Manhwa & webtoons', /manhwa|webtoon/i], ['Manga', /\bmanga\b/i], ['Light novels', /light[ ._-]?novel|\bLN\b/i]].find(([, re]) => re.test(where))?.[0]
    || (kind === 'comic' ? 'Comics' : null);
};
const xmlText = (xml, tag) => {
  const m = xml.match(new RegExp(`<(?:[a-z]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[a-z]+:)?${tag}>`, 'i'));
  return m ? decode(m[1].replace(/<[^>]+>/g, '').trim()) : null;
};
const xmlAll = (xml, tag) => [...xml.matchAll(new RegExp(`<(?:[a-z]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[a-z]+:)?${tag}>`, 'gi'))].map((m) => decode(m[1].replace(/<[^>]+>/g, '').trim())).filter(Boolean);
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1] || null;

async function epubInfo(full) {
  const entries = await zipIndex(full), byName = new Map(entries.map((e) => [e.name, e]));
  const container = byName.get('META-INF/container.xml');
  const opfPath = container ? attr((await zipRead(full, container)).toString('utf8').match(/<rootfile\b[^>]*>/i)?.[0] || '', 'full-path') : entries.find((e) => /\.opf$/i.test(e.name))?.name;
  const opfE = opfPath && byName.get(opfPath);
  if (!opfE) return {};
  const opf = (await zipRead(full, opfE)).toString('utf8'), base = path.posix.dirname(opfPath);
  const items = [...opf.matchAll(/<item\b[^>]*>/gi)].map((m) => m[0]);
  // The cover: <meta name="cover" content="id">, or an item marked cover-image, or one named like a cover
  const coverId = attr(opf.match(/<meta\b[^>]*name\s*=\s*["']cover["'][^>]*>/i)?.[0] || '', 'content');
  const pick = items.find((t) => coverId && attr(t, 'id') === coverId) || items.find((t) => /cover-image/i.test(attr(t, 'properties') || '')) || items.find((t) => /cover/i.test(attr(t, 'href') || '') && IMAGE.test(attr(t, 'href') || ''));
  const href = pick && attr(pick, 'href');
  const cover = href ? path.posix.normalize(path.posix.join(base === '.' ? '' : base, decodeURIComponent(href))) : null;
  return {
    title: xmlText(opf, 'title'), author: xmlAll(opf, 'creator').slice(0, 2).join(' & ') || null, subjects: xmlAll(opf, 'subject').slice(0, 12),
    year: Number(xmlText(opf, 'date')?.slice(0, 4)) || null, about: xmlText(opf, 'description')?.replace(/\s+/g, ' ').slice(0, 600) || null,
    language: xmlText(opf, 'language'), series: attr(opf.match(/<meta\b[^>]*name\s*=\s*["']calibre:series["'][^>]*>/i)?.[0] || '', 'content'),
    cover: cover && byName.has(cover) ? cover : null,
  };
}
async function comicInfo(full) {
  const pages = (await zipIndex(full)).filter((e) => IMAGE.test(e.name) && !e.name.startsWith('__MACOSX')).sort((a, b) => natural.compare(a.name, b.name));
  return { pages: pages.length, cover: pages[0]?.name || null };
}

// A file name like "Author - Title (2019) [epub]" -> a tidy title and author
function fromName(rel) {
  let n = path.posix.basename(rel).replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ').replace(/\[[^\]]*\]|\{[^}]*\}/g, ' ');
  const year = Number(n.match(/\((\d{4})\)/)?.[1]) || null;
  n = n.replace(/\(\d{4}\)|\((?:retail|ebook|epub|pdf)[^)]*\)/gi, ' ').replace(/\s{2,}/g, ' ').trim();
  const m = n.match(/^(.+?)\s+-\s+(.+)$/);
  return m ? { author: m[1].trim(), title: m[2].trim(), year } : { author: null, title: n, year };
}

const cache = new Map(); // file -> { stamp, data }
async function info(rel) {
  const full = path.join(ROOT, rel), s = await fs.stat(full).catch(() => null);
  if (!s) return null;
  const stamp = `${s.size}:${s.mtimeMs}`;
  if (cache.get(rel)?.stamp === stamp) return cache.get(rel).data;
  const ext = path.extname(rel).slice(1).toLowerCase(), kind = ext === 'cbz' || ext === 'cbr' ? 'comic' : ext === 'pdf' ? 'pdf' : ext === 'epub' ? 'epub' : 'other';
  let meta = {};
  try { meta = kind === 'epub' ? await epubInfo(full) : kind === 'comic' && ext === 'cbz' ? await comicInfo(full) : {}; } catch { /* unreadable: the file name will do */ }
  const name = fromName(rel);
  const data = {
    file: rel, kind, format: ext.toUpperCase(), readable: READABLE.test(rel), size: s.size, added: s.mtimeMs,
    title: meta.title || name.title, author: meta.author || name.author, year: meta.year || name.year, about: meta.about || null,
    series: meta.series || null, pages: meta.pages || null, subjects: meta.subjects || [],
    cover: meta.cover ? `/api/books/cover?file=${encodeURIComponent(rel)}` : null,
  };
  data.shelf = shelfOf(data.subjects, kind, rel);
  cache.set(rel, { stamp, data, cover: meta.cover || null });
  return data;
}

export async function list() {
  const files = (await Promise.all([walk('torrents/books'), walk('media/books')])).flat();
  const out = [];
  for (let i = 0; i < files.length; i += 8) out.push(...(await Promise.all(files.slice(i, i + 8).map(info))));
  // A finished download and its library copy are the same book: keep the library one
  const seen = new Map();
  for (const b of out.filter(Boolean)) {
    const key = `${b.title.toLowerCase()}|${(b.author || '').toLowerCase()}|${b.format}`;
    const had = seen.get(key);
    if (!had || (b.file.startsWith('media/') && !had.file.startsWith('media/'))) seen.set(key, b);
  }
  return [...seen.values()].sort((a, b) => b.added - a.added);
}

export async function cover(req, res) {
  const full = await locateBook(req.query.file), rel = String(req.query.file);
  await info(rel);
  const inside = cache.get(rel)?.cover;
  if (!inside) throw fail(404, 'No cover.');
  const e = (await zipIndex(full)).find((x) => x.name === inside);
  if (!e) throw fail(404, 'No cover.');
  res.set('Cache-Control', 'private, max-age=86400').type(path.extname(inside)).send(await zipRead(full, e, 15e6));
}

// The whole file, for the EPUB and PDF readers (and "save to this device")
const TYPE = { '.epub': 'application/epub+zip', '.pdf': 'application/pdf', '.cbz': 'application/vnd.comicbook+zip' };
export async function file(req, res) {
  const full = await locateBook(req.query.file);
  if (req.query.dl) res.attachment(path.basename(full));
  res.type(TYPE[path.extname(full).toLowerCase()] || 'application/octet-stream');
  res.sendFile(full, { dotfiles: 'allow', cacheControl: false, headers: { 'Cache-Control': 'private, max-age=3600' } }, (e) => { if (e && !res.headersSent) res.status(e.status || 500).end(); });
}

// One page of a comic, by number (1 = first)
export async function page(req, res) {
  const full = await locateBook(req.query.file);
  if (!/\.cbz$/i.test(full)) throw fail(400, 'Only CBZ comics have pages here.');
  const pages = (await zipIndex(full)).filter((e) => IMAGE.test(e.name) && !e.name.startsWith('__MACOSX')).sort((a, b) => natural.compare(a.name, b.name));
  const n = Math.max(1, Math.min(pages.length, Number(req.query.n) || 1)), e = pages[n - 1];
  if (!e) throw fail(404, 'No pages in that comic.');
  res.set('Cache-Control', 'private, max-age=86400').set('X-Pages', String(pages.length)).type(path.extname(e.name)).send(await zipRead(full, e));
}

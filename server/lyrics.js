// Lyrics for a song: a .lrc file next to it first (yours), then lyrics stored in the file, then LRCLIB
// (a free, public lyrics library, also what Jellyfin's lyrics plugin uses). Timed lines come back as
// [{ t: seconds, line }] so the player can follow along; otherwise plain text.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { locate, AUDIO } from './media.js';

const memo = new Map();
const LRC = /^\s*\[(\d{1,3}):(\d{2}(?:[.:]\d{1,3})?)\](.*)$/;
// "[01:23.45]words" (a line can carry several stamps) -> timed lines
export function readLrc(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [];
    let rest = raw, m;
    while ((m = rest.match(LRC))) { stamps.push(Number(m[1]) * 60 + Number(m[2].replace(':', '.'))); rest = m[3]; }
    for (const t of stamps) out.push({ t, line: rest.trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}
const clean = (s) => String(s || '').replace(/\s*[([](feat\.?|ft\.?|with) [^)\]]*[)\]]/i, '').replace(/\s*-\s*(remaster(ed)?|live|radio edit|mono|stereo)[^-]*$/i, '').trim();

async function fromLrclib({ title, artist, album, duration }) {
  if (!title || !artist) return null;
  const head = { 'User-Agent': 'Radiant (home media app)' };
  const q = new URLSearchParams({ track_name: clean(title), artist_name: artist, ...(album ? { album_name: album } : {}), ...(duration ? { duration: Math.round(duration) } : {}) });
  let r = await fetch(`https://lrclib.net/api/get?${q}`, { headers: head, signal: AbortSignal.timeout(8000) }).catch(() => null);
  let j = r?.ok ? await r.json().catch(() => null) : null;
  if (!j) {
    // A looser search when the exact one misses (different album, a few seconds' difference)
    r = await fetch(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: clean(title), artist_name: artist })}`, { headers: head, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const list = r?.ok ? await r.json().catch(() => []) : [];
    j = list.find((x) => x.syncedLyrics && (!duration || Math.abs(x.duration - duration) < 4)) || list.find((x) => x.syncedLyrics || x.plainLyrics) || null;
  }
  if (!j) return null;
  if (j.instrumental) return { instrumental: true, source: 'LRCLIB' };
  const lines = readLrc(j.syncedLyrics);
  return lines.length ? { lines, source: 'LRCLIB' } : j.plainLyrics ? { plain: j.plainLyrics, source: 'LRCLIB' } : null;
}

export async function lyrics(rel) {
  if (memo.has(rel)) return memo.get(rel);
  const full = await locate(rel, [AUDIO]);
  let out = null;
  // 1. song.lrc (or song.txt) beside song.flac
  const base = full.replace(/\.[^.]+$/, '');
  for (const ext of ['.lrc', '.LRC', '.txt']) {
    const t = await fs.readFile(base + ext, 'utf8').catch(() => null);
    if (t) { const lines = readLrc(t); out = lines.length ? { lines, source: 'Your .lrc file' } : { plain: t, source: 'Your lyrics file' }; break; }
  }
  // 2. Lyrics inside the file's tags
  let meta = null;
  if (!out) {
    meta = await parseFile(full, { duration: true, skipCovers: true }).catch(() => null);
    for (const l of meta?.common?.lyrics || []) {
      if (typeof l === 'string' && l.trim()) { const lines = readLrc(l); out = lines.length ? { lines, source: 'The song file' } : { plain: l, source: 'The song file' }; break; }
      if (l?.syncText?.length) { out = { lines: l.syncText.map((x) => ({ t: (x.timestamp || 0) / (l.timeStampFormat === 1 ? 1 : 1000), line: String(x.text || '').trim() })), source: 'The song file' }; break; }
      if (l?.text?.trim()) { const lines = readLrc(l.text); out = lines.length ? { lines, source: 'The song file' } : { plain: l.text, source: 'The song file' }; break; }
    }
  }
  // 3. LRCLIB, by artist, title, album and length
  if (!out) {
    const c = meta?.common || {};
    out = await fromLrclib({ title: c.title || path.basename(base).replace(/^\d{1,3}[\s._-]+/, ''), artist: c.artist || c.albumartist, album: c.album, duration: meta?.format?.duration }).catch(() => null);
  }
  out ||= { none: true };
  if (memo.size > 500) memo.clear();
  memo.set(rel, out);
  return out;
}

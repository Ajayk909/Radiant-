// TorBox: a paid cloud torrent service. Releases it already holds ("cached") arrive at full speed:
// play them straight from TorBox, or save them into the library without seeding.
// The API key is kept only in DATA_DIR/torbox.json (or TORBOX_KEY); it never goes to a browser.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const API = 'https://api.torbox.app/v1/api';
const PLANS = { 0: 'Free', 1: 'Essential', 2: 'Pro', 3: 'Standard' };
const VIDEO = /\.(mkv|mp4|m4v|avi|mov|webm|ts|wmv)$/i;

export default function torbox({ dataDir, mediaDir, log = console.log }) {
  const FILE = path.join(dataDir, 'torbox.json');
  let cfg = null;
  const load = async () => (cfg ??= await fsp.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({})));
  const key = async () => (await load()).key || process.env.TORBOX_KEY || '';

  async function tb(p, { method = 'GET', query, form, json, token } = {}) {
    const k = token || (await key());
    if (!k) throw Object.assign(new Error('TorBox is not set up. Add your API key in Settings.'), { status: 409 });
    const u = new URL(API + p);
    for (const [a, b] of Object.entries(query || {})) if (b != null) u.searchParams.set(a, String(b));
    const headers = { Authorization: `Bearer ${k}` };
    let body;
    if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); } else if (form) body = form;
    const r = await fetch(u, { method, headers, body, signal: AbortSignal.timeout(30000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) {
      const msg = d.detail || d.error || `TorBox answered ${r.status}`;
      throw Object.assign(new Error(/auth|token|key/i.test(String(d.error || '')) ? 'TorBox did not accept the API key.' : msg), { status: r.status === 401 || r.status === 403 ? 401 : 502 });
    }
    return d.data;
  }

  // ---- The account ----
  async function status() {
    if (!(await key())) return { connected: false };
    try {
      const me = await tb('/user/me');
      return { connected: true, plan: PLANS[me?.plan] || 'Free', expires: me?.premium_expires_at || null, api: me?.plan !== 0 && me?.plan != null };
    } catch (e) { return { connected: false, error: e.message, hasKey: true }; }
  }
  async function setKey(k) {
    k = String(k || '').trim();
    if (!/^[A-Za-z0-9-]{16,80}$/.test(k)) throw Object.assign(new Error('That does not look like a TorBox API key.'), { status: 400 });
    const me = await tb('/user/me', { token: k });
    if (me?.plan === 0) throw Object.assign(new Error('This TorBox account is on the free plan, which has no API access. Essential or higher is needed.'), { status: 400 });
    await load(); cfg.key = k;
    await fsp.mkdir(dataDir, { recursive: true });
    await fsp.writeFile(FILE + '.tmp', JSON.stringify(cfg), { mode: 0o600 }); await fsp.rename(FILE + '.tmp', FILE);
    return status();
  }
  async function forget() { await load(); delete cfg.key; await fsp.writeFile(FILE, JSON.stringify(cfg)); return { connected: false }; }

  // ---- Which releases are ready instantly ----
  const cacheMemo = new Map(); // hash -> [cached, when]
  async function cached(hashes) {
    const want = [...new Set((hashes || []).map((h) => String(h).toLowerCase()).filter((h) => /^[a-f0-9]{40}$/.test(h)))];
    const now = Date.now(), out = new Set(), ask = [];
    for (const h of want) { const m = cacheMemo.get(h); if (m && now - m[1] < 10 * 60e3) { if (m[0]) out.add(h); } else ask.push(h); }
    for (let i = 0; i < ask.length; i += 100) {
      const part = ask.slice(i, i + 100);
      const d = await tb('/torrents/checkcached', { query: { hash: part.join(','), format: 'object' } }).catch(() => null);
      const got = new Set(Object.keys(d || {}).map((h) => h.toLowerCase()).filter((h) => (d[h]?.size ?? 1) > 0));
      for (const h of part) { cacheMemo.set(h, [got.has(h), now]); if (got.has(h)) out.add(h); }
    }
    if (cacheMemo.size > 20000) cacheMemo.clear();
    return [...out];
  }

  // ---- Searching TorBox itself (its Search API): only releases it already has, no indexers involved ----
  const SEARCH = 'https://search-api.torbox.app';
  async function sget(p, query) {
    const u = new URL(SEARCH + p);
    for (const [a, b] of Object.entries(query || {})) if (b != null && b !== '') u.searchParams.set(a, String(b));
    const r = await fetch(u, { headers: { Authorization: `Bearer ${await key()}` }, signal: AbortSignal.timeout(25000) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.success === false) throw Object.assign(new Error(d.detail || d.error || d.message || `TorBox search answered ${r.status}`), { status: 502 });
    return d.data || {};
  }
  // TorBox's search finds the torrents (by IMDb/TMDB ID and by name); TorBox's cache check then says which are instant.
  // The search's own "cached" flag misses new releases, so it isn't relied on.
  async function search({ imdb, tmdb, kind, query, season, episode }) {
    if (!(await key())) throw Object.assign(new Error('TorBox is not set up. Add your API key in Settings → TorBox.'), { status: 409 });
    const q = { check_cache: 'true', metadata: 'false', season, episode };
    const ids = [imdb && `imdb:${imdb}`, tmdb && `tmdb:${tmdb}`].filter(Boolean);
    const asks = ids.map((id) => sget(`/torrents/${id}`, q));
    if (query) asks.push(sget(`/torrents/search/${encodeURIComponent(query)}`, q));
    const got = await Promise.allSettled(asks);
    for (const g of got) if (g.status === 'rejected') log('torbox search:', g.reason?.message);
    if (got.length && got.every((g) => g.status === 'rejected')) throw Object.assign(new Error(got[0].reason?.message || 'TorBox search did not answer.'), { status: 502 });
    const byHash = new Map();
    for (const g of got) for (const t of (g.status === 'fulfilled' && g.value?.torrents) || []) {
      const hash = String(t.hash || '').toLowerCase();
      if (/^[a-f0-9]{40}$/.test(hash) && !byHash.has(hash)) byHash.set(hash, t);
    }
    const flagged = [...byHash].filter(([, t]) => t.cached === true || t.cached === 'true').map(([h]) => h);
    const sure = new Set([...flagged, ...(await cached([...byHash.keys()]).catch(() => []))]);
    return [...byHash].filter(([h]) => sure.has(h)).map(([hash, t]) => ({
      guid: `tb:${hash}`, title: t.raw_title || t.title, size: Number(t.size) || 0, seeders: t.last_known_seeders ?? null, leechers: t.last_known_peers ?? null,
      indexer: 'TorBox', age: null, protocol: 'torrent', hash, magnetUrl: t.magnet || `magnet:?xt=urn:btih:${hash}`, downloadUrl: null, cached: true,
    })).filter((r) => r.title);
  }

  // ---- Sending a release to TorBox ----
  // `got` is { magnet } or { torrent: Buffer }, as Radiant's release fetcher returns it
  async function add(got, name) {
    const fd = new FormData();
    if (got.magnet) fd.append('magnet', got.magnet);
    else fd.append('file', new Blob([got.torrent], { type: 'application/x-bittorrent' }), 'release.torrent');
    if (name) fd.append('name', String(name).slice(0, 200));
    fd.append('seed', '3'); // don't seed from TorBox after it finishes
    const d = await tb('/torrents/createtorrent', { method: 'POST', form: fd });
    const id = d?.torrent_id ?? d?.id;
    if (id == null) throw new Error('TorBox did not say which item it made.');
    return { id, hash: d?.hash || null };
  }

  // One item, in plain terms
  async function item(id) {
    const t = await tb('/torrents/mylist', { query: { id, bypass_cache: 'true' } });
    if (!t) throw Object.assign(new Error('TorBox no longer has this item.'), { status: 404 });
    const files = (t.files || []).map((f) => ({ id: f.id, name: f.short_name || path.basename(String(f.name || '')), path: f.name, size: f.size, video: VIDEO.test(String(f.name || '')) }));
    const ready = !!(t.download_finished || t.download_present);
    return {
      id: t.id, name: t.name, size: t.size, hash: t.hash, ready, state: t.download_state, progress: ready ? 1 : Number(t.progress) || 0,
      speed: t.download_speed || 0, eta: t.eta || null, seeds: t.seeds ?? null,
      files: files.sort((a, b) => Number(b.video) - Number(a.video) || b.size - a.size),
    };
  }
  async function remove(id) {
    await tb('/torrents/controltorrent', { method: 'POST', json: { torrent_id: Number(id), operation: 'delete' } }).catch((e) => log('torbox delete:', e.message));
  }

  // A short-lived CDN link for one file. Asked for without redirect, so the key stays on the server.
  async function link(id, fileId) {
    const u = await tb('/torrents/requestdl', { query: { token: await key(), torrent_id: id, file_id: fileId, redirect: 'false' } });
    if (!u || typeof u !== 'string') throw new Error('TorBox did not give a link for this file.');
    return u;
  }

  // ---- Saving into the library (no seeding): files land in torrents/torbox, then Radarr/Sonarr/Lidarr import them ----
  const SAVE_ROOT = path.join(mediaDir, 'torrents', 'torbox');
  const jobs = new Map();
  const safe = (s) => String(s || 'download').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'download';
  async function writable() {
    try { await fsp.mkdir(SAVE_ROOT, { recursive: true }); const t = path.join(SAVE_ROOT, '.radiant-write-test'); await fsp.writeFile(t, ''); await fsp.unlink(t); return true; } catch { return false; }
  }
  // done(folderRel) runs after the files are on disk; relative to the media root (e.g. torrents/torbox/Name)
  async function save(id, fileIds, { title, done } = {}) {
    if (!(await writable())) throw Object.assign(new Error('Radiant cannot write to D:\\data\\torrents\\torbox yet. Run the one-time rebuild from the setup notes, then try again.'), { status: 409 });
    const it = await item(id);
    if (!it.ready) throw Object.assign(new Error('TorBox is still fetching this one. Try again when it says ready.'), { status: 409 });
    const pick = it.files.filter((f) => (fileIds?.length ? fileIds.map(String).includes(String(f.id)) : f.video));
    if (!pick.length) throw Object.assign(new Error('No files to save.'), { status: 400 });
    const folder = safe(title || it.name), dir = path.join(SAVE_ROOT, folder);
    const job = { id: `${id}`, name: title || it.name, total: pick.reduce((a, f) => a + (f.size || 0), 0), got: 0, state: 'saving', error: null, started: Date.now() };
    jobs.set(job.id, job);
    (async () => {
      try {
        await fsp.mkdir(dir, { recursive: true });
        for (const f of pick) {
          const r = await fetch(await link(id, f.id));
          if (!r.ok || !r.body) throw new Error(`TorBox link failed (${r.status}).`);
          const dest = path.join(dir, safe(path.basename(f.name)));
          const src = Readable.fromWeb(r.body);
          src.on('data', (c) => { job.got += c.length; });
          await pipeline(src, fs.createWriteStream(dest + '.part'));
          await fsp.rename(dest + '.part', dest);
        }
        job.state = 'importing';
        await done?.(path.relative(mediaDir, dir).split(path.sep).join('/'));
        job.state = 'done';
        remove(id); // the files are home; free the TorBox slot
      } catch (e) { job.state = 'failed'; job.error = e.message; log('torbox save:', e.message); }
    })();
    return job;
  }
  const listJobs = () => [...jobs.values()].sort((a, b) => b.started - a.started).slice(0, 20);

  return { status, setKey, forget, cached, search, add, item, remove, link, save, jobs: listJobs, writable, key };
}

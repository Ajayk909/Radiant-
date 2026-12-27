// TorBox: a paid cloud torrent service. Releases it already holds ("cached") arrive at full speed:
// play them straight from TorBox, or save them into the library without seeding.
// The API key is kept only in DATA_DIR/torbox.json (or TORBOX_KEY); it never goes to a browser.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { parseBuffer } from 'music-metadata';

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

  // ---- Sending a release to TorBox ----
  // `got` is { magnet } or { torrent: Buffer }, as Radiant's release fetcher returns it
  const keep = new Set(); // hashes you added yourself: a language peek never removes these
  let mineMemo = { at: 0, set: new Set() };
  async function accountHashes() {
    if (Date.now() - mineMemo.at < 30e3) return mineMemo.set;
    const list = await tb('/torrents/mylist', { query: { bypass_cache: 'true', limit: 1000 } }).catch(() => null);
    mineMemo = { at: Date.now(), set: new Set((Array.isArray(list) ? list : []).map((t) => String(t.hash || '').toLowerCase())) };
    return mineMemo.set;
  }
  async function add(got, name, { mine = false } = {}) {
    const fd = new FormData();
    if (got.magnet) fd.append('magnet', got.magnet);
    else fd.append('file', new Blob([got.torrent], { type: 'application/x-bittorrent' }), 'release.torrent');
    if (name) fd.append('name', String(name).slice(0, 200));
    fd.append('seed', '3'); // don't seed from TorBox after it finishes
    const d = await tb('/torrents/createtorrent', { method: 'POST', form: fd });
    const id = d?.torrent_id ?? d?.id;
    if (id == null) throw new Error('TorBox did not say which item it made.');
    const h = String(d?.hash || /btih:([a-f0-9]{40})/i.exec(got.magnet || '')?.[1] || '').toLowerCase();
    if (mine && h) keep.add(h);
    return { id, hash: h || null };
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

  // ---- Audio and subtitle languages, without downloading the film ----
  // MKV files list their tracks at the very start, so the first ~0.75 MB is enough. MP4 often doesn't (left to the name).
  const SUB = /\.(srt|ass|ssa|sub|vtt|idx|sup)$/i;
  const MIME = { mkv: 'video/x-matroska', webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime' };
  async function readTracks(id, file) {
    const ext = String(file.name).split('.').pop().toLowerCase();
    if (!MIME[ext]) return null;
    const r = await fetch(await link(id, file.id), { headers: { Range: 'bytes=0-786431' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`TorBox link answered ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const m = await parseBuffer(buf, { mimeType: MIME[ext] }, { duration: false, skipCovers: true, skipPostHeaders: true });
    const tr = m.format.trackInfo || [];
    // Matroska track types: 2 audio, 17 subtitles. MP4 parsers also give type names.
    const isA = (t) => t.type === 2 || t.type === 'audio' || !!t.audio, isS = (t) => t.type === 17 || t.type === 'subtitle';
    const lang = (t) => (t.language && !/^(und|zxx|mis)$/i.test(t.language) ? String(t.language).toLowerCase() : null);
    return {
      audio: tr.filter(isA).map((t) => ({ lang: lang(t), name: t.name || null, codec: t.codecName || null, ch: t.audio?.channels || null })),
      subs: tr.filter(isS).map((t) => ({ lang: lang(t), name: t.name || null, forced: !!t.flagForced })),
    };
  }
  // Subtitle files that come in the torrent ("English.srt", "2_eng.srt")
  const sideSubs = (files) => files.filter((f) => SUB.test(f.name)).map((f) => ({ lang: (/(?:^|[^a-z])(eng|english|spa|spanish|fre|fra|french|ger|deu|german|ita|italian|por|portuguese|hin|hindi|jpn|japanese|kor|korean|chi|zho|chinese|ara|arabic|rus|russian|tur|turkish|dut|nld|dutch|pol|polish)(?:[^a-z]|$)/i.exec(f.name)?.[1] || '').toLowerCase() || null, name: f.name, file: true }));
  async function tracks(id, fileId) {
    const it = await item(id);
    const f = it.files.find((x) => String(x.id) === String(fileId)) || it.files.find((x) => x.video);
    if (!f) return null;
    const t = await readTracks(id, f).catch((e) => { log('torbox tracks:', e.message); return null; });
    return { file: f.name, audio: t?.audio || [], subs: [...(t?.subs || []), ...sideSubs(it.files)], read: !!t };
  }
  // For a list: find out the languages of releases TorBox has, remembered on disk by torrent hash.
  // Each one is added to TorBox (instant when cached), read, and removed again unless it was already in the account.
  const LANGS = path.join(dataDir, 'torbox-langs.json');
  let langs = null; const probing = new Map(); let langSave = null;
  const loadLangs = async () => (langs ??= await fsp.readFile(LANGS, 'utf8').then(JSON.parse).catch(() => ({})));
  const keepLangs = () => { clearTimeout(langSave); langSave = setTimeout(() => fsp.writeFile(LANGS, JSON.stringify(langs)).catch(() => {}), 1500); };
  let running = 0; const queue = [];
  const slot = () => new Promise((res) => { if (running < 2) { running++; res(); } else queue.push(res); });
  const free = () => { const n = queue.shift(); if (n) n(); else running--; };
  async function probeOne(hash, magnet) {
    await slot();
    let id = null, had = false;
    try {
      had = (await accountHashes()).has(hash);
      ({ id } = await add({ magnet: magnet || `magnet:?xt=urn:btih:${hash}` }));
      let it = null;
      for (let i = 0; i < 12; i++) { it = await item(id); if (it.ready) break; await new Promise((r) => setTimeout(r, 1500)); }
      if (!it?.ready) return null;
      const f = it.files.find((x) => x.video);
      const t = f ? await readTracks(id, f).catch(() => null) : null;
      const out = { at: Date.now(), audio: t?.audio || [], subs: [...(t?.subs || []), ...sideSubs(it.files)], read: !!t };
      (await loadLangs())[hash] = out; keepLangs();
      return out;
    } finally {
      if (id != null && !had && !keep.has(hash)) remove(id);
      free();
    }
  }
  async function langsFor(list, max = 5) {
    const known = await loadLangs(), out = {};
    let started = 0;
    for (const { hash, magnetUrl } of list) {
      const h = String(hash || '').toLowerCase();
      if (!/^[a-f0-9]{40}$/.test(h)) continue;
      if (known[h]) { out[h] = known[h]; continue; }
      if (!probing.has(h) && started < max) { started++; probing.set(h, probeOne(h, magnetUrl).catch((e) => { log('torbox langs:', e.message); return null; }).finally(() => setTimeout(() => probing.delete(h), 60e3))); }
      out[h] = probing.has(h) ? 'pending' : null;
    }
    return out;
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

  return { status, setKey, forget, cached, tracks, langsFor, add, item, remove, link, save, jobs: listJobs, writable, key };
}

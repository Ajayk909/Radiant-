// The add-on services (Lidarr, Bazarr, Tautulli, Cleanuparr), games, and the safety checks that run in the background.
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import path from 'node:path';

const MEDIA = path.resolve(process.env.MEDIA_DIR || '/media');
const SCANNER = path.resolve(process.env.SCANNER_DIR || '/scanner');
const HOST_DATA = (process.env.HOST_DATA_DIR || 'D:\\data').replace(/[\\/]+$/, '');
const DANGEROUS = /\.(exe|scr|bat|cmd|lnk|vbs|vbe|ps1|msi|com|pif|hta|jse?|wsf|wsh|cpl|reg|jar)$/i;
const ARCHIVE = /\.(rar|r\d\d|zip|7z|001)$/i;
// Release groups with a long public track record for PC games. A name here is a hint, not a guarantee.
const KNOWN_GAME_GROUPS = /\b(fitgirl|dodi|elamigos|kaos|gog|codex|rune|tenoke|razor1911|skidrow|plaza|empress|cpy|tinyiso|darksiders|flt|hoodlum|reloaded|prophet|chronos|simplex|doge|i_know|gog-games)\b/i;
const GAME_CATS = ['games'];
const sizeGB = (n) => n / 1024 ** 3;

// How much to trust a game release: shown as a label in Radiant, never used to hide anything
export function trust(r) {
  const reasons = [], name = String(r.title || '');
  if ((r.seeders ?? 0) < 5) reasons.push('Very few seeders');
  if (r.size && r.size < 150 * 1024 ** 2) reasons.push('Too small for a full game');
  if (DANGEROUS.test(name) || /\.(exe|scr|lnk|bat)\b/i.test(name)) reasons.push('Name ends like a program');
  if (/\b(keygen|activator|crack[\s._-]?only|password|patch\.exe|loader|kms)\b/i.test(name)) reasons.push('Crack or keygen only');
  if (/\b(free download|direct link|full version free)\b/i.test(name)) reasons.push('Spam-style name');
  const known = KNOWN_GAME_GROUPS.test(name);
  return { trust: reasons.length ? 'low' : known ? 'known' : 'normal', reasons, group: known ? name.match(KNOWN_GAME_GROUPS)[0] : null };
}

export default function extras({ cfg, call, qbit, notify, log = console.log }) {
  const Lid = (p, o) => call('lidarr', '/api/v1' + p, o);
  const img = (images, type) => images?.find((i) => i.coverType === type)?.remoteUrl || images?.find((i) => i.coverType === type)?.url || null;

  // ---------- Music (Lidarr) ----------
  async function musicLibrary() {
    const [artists, albums] = await Promise.all([Lid('/artist'), Lid('/album')]);
    const byArtist = new Map(artists.map((a) => [a.id, a]));
    return {
      artists: artists.map((a) => ({ id: a.id, foreignId: a.foreignArtistId, name: a.artistName, overview: (a.overview || '').slice(0, 400), image: img(a.images, 'poster') || img(a.images, 'fanart'),
        albums: a.statistics?.albumCount || 0, tracks: a.statistics?.trackFileCount || 0, size: a.statistics?.sizeOnDisk || 0, monitored: a.monitored })).sort((x, y) => x.name.localeCompare(y.name)),
      albums: albums.filter((al) => al.monitored || al.statistics?.trackFileCount).map((al) => ({ id: al.id, foreignId: al.foreignAlbumId, title: al.title, artist: byArtist.get(al.artistId)?.artistName || '',
        year: (al.releaseDate || '').slice(0, 4), cover: img(al.images, 'cover'), have: al.statistics?.trackFileCount || 0, total: al.statistics?.totalTrackCount || al.statistics?.trackCount || 0,
        size: al.statistics?.sizeOnDisk || 0, monitored: al.monitored })).sort((x, y) => (y.have > 0) - (x.have > 0) || x.artist.localeCompare(y.artist)),
    };
  }
  async function musicLookup(q) {
    q = String(q || '').trim().slice(0, 100);
    if (!q) return { artists: [], albums: [] };
    const [artists, albums, mine] = await Promise.all([Lid(`/artist/lookup?term=${encodeURIComponent(q)}`).catch(() => []), Lid(`/album/lookup?term=${encodeURIComponent(q)}`).catch(() => []), Lid('/artist')]);
    const have = new Set(mine.map((a) => a.foreignArtistId));
    return {
      artists: artists.slice(0, 8).map((a) => ({ foreignId: a.foreignArtistId, name: a.artistName, image: img(a.images, 'poster') || img(a.images, 'fanart'), kind: a.artistType || '', inLibrary: have.has(a.foreignArtistId) })),
      albums: albums.slice(0, 12).map((al) => ({ foreignId: al.foreignAlbumId, title: al.title, artist: al.artist?.artistName || '', year: (al.releaseDate || '').slice(0, 4), cover: img(al.images, 'cover'), type: al.albumType || '' })),
    };
  }
  async function musicAdd({ kind, foreignId }) {
    if (!/^[\w-]{6,64}$/.test(String(foreignId || ''))) throw Object.assign(new Error('Bad id.'), { status: 400 });
    const [root] = await Lid('/rootfolder');
    if (!root) throw Object.assign(new Error('Lidarr has no music folder yet.'), { status: 503 });
    const place = { qualityProfileId: root.defaultQualityProfileId, metadataProfileId: root.defaultMetadataProfileId, rootFolderPath: root.path };
    if (kind === 'artist') {
      const existing = (await Lid('/artist')).find((a) => a.foreignArtistId === foreignId);
      if (existing) { await Lid('/command', { method: 'POST', body: { name: 'ArtistSearch', artistId: existing.id } }); return { ok: true, name: existing.artistName, already: true }; }
      const [a] = await Lid(`/artist/lookup?term=lidarr:${foreignId}`);
      if (!a) throw Object.assign(new Error("Lidarr couldn't find that artist."), { status: 404 });
      const made = await Lid('/artist', { method: 'POST', body: { ...a, ...place, monitored: true, monitorNewItems: 'all', addOptions: { monitor: 'all', searchForMissingAlbums: true } } });
      return { ok: true, name: made.artistName };
    }
    const [al] = await Lid(`/album/lookup?term=lidarr:${foreignId}`);
    if (!al) throw Object.assign(new Error("Lidarr couldn't find that album."), { status: 404 });
    const had = (await Lid('/album')).find((x) => x.foreignAlbumId === foreignId);
    if (had) {
      await Lid('/album/monitor', { method: 'PUT', body: { albumIds: [had.id], monitored: true } });
      await Lid('/command', { method: 'POST', body: { name: 'AlbumSearch', albumIds: [had.id] } });
      return { ok: true, name: had.title };
    }
    const artist = (await Lid('/artist')).find((a) => a.foreignArtistId === al.artist?.foreignArtistId);
    const body = { ...al, monitored: true, addOptions: { searchForNewAlbum: true },
      artist: artist ? { ...artist } : { ...al.artist, ...place, monitored: true, monitorNewItems: 'none', addOptions: { monitor: 'none', searchForMissingAlbums: false } } };
    const made = await Lid('/album', { method: 'POST', body });
    return { ok: true, name: made.title };
  }

  // ---------- Subtitles (Bazarr) ----------
  async function subtitles(type, tmdbId) {
    const B = (p) => call('bazarr', '/api' + p);
    if (type === 'tv') {
      const s = (await call('sonarr', '/api/v3/series')).find((x) => x.tmdbId === tmdbId);
      if (!s) return null;
      const d = (await B(`/series?seriesid[]=${s.id}`)).data?.[0];
      return d ? { kind: 'tv', episodes: d.episodeFileCount ?? null, missing: d.episodeMissingCount ?? 0, profile: d.profileId ? 'English' : null } : null;
    }
    const [m] = await call('radarr', '/api/v3/movie', { query: { tmdbId } });
    if (!m?.hasFile) return null;
    const d = (await B(`/movies?radarrid[]=${m.id}`)).data?.[0];
    if (!d) return null;
    const lang = (x) => x.name || x.code2;
    return { kind: 'movie', have: [...new Set((d.subtitles || []).map(lang))], embedded: (d.subtitles || []).some((x) => !x.path), missing: [...new Set((d.missing_subtitles || []).map(lang))] };
  }

  // ---------- Watched (Tautulli) ----------
  const T = async (cmd, params = {}) => {
    if (!cfg.tautulli.key) throw Object.assign(new Error("Tautulli isn't connected yet."), { status: 503 });
    const u = new URL(cfg.tautulli.url + '/api/v2'); u.searchParams.set('apikey', cfg.tautulli.key); u.searchParams.set('cmd', cmd);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (j.response?.result !== 'success') throw new Error('Tautulli: ' + (j.response?.message || r.status));
    return j.response.data;
  };
  const tmdbOf = new Map();
  async function toTmdb(key) {
    if (!key) return null;
    if (tmdbOf.has(key)) return tmdbOf.get(key);
    const md = await T('get_metadata', { rating_key: key }).catch(() => null);
    const g = (md?.guids || []).find((x) => String(x).startsWith('tmdb://'));
    const v = g ? Number(String(g).slice(7)) : null; tmdbOf.set(key, v); return v;
  }
  async function watched() {
    const [hist, stats] = await Promise.all([T('get_history', { length: 40 }), T('get_home_stats', { time_range: 90, stats_count: 10, stat_type: 'plays' })]);
    const seen = new Set(), recent = [];
    for (const h of hist.data || []) {
      const key = h.media_type === 'episode' ? h.grandparent_rating_key : h.rating_key;
      if (!key || seen.has(key)) continue; seen.add(key);
      recent.push({ key: String(key), type: h.media_type === 'episode' ? 'tv' : 'movie', title: h.media_type === 'episode' ? h.grandparent_title : h.title, sub: h.media_type === 'episode' ? h.title : String(h.year || ''),
        when: h.date * 1000, user: h.friendly_name, percent: h.percent_complete });
      if (recent.length >= 12) break;
    }
    const top = [];
    for (const id of ['top_movies', 'top_tv']) for (const r of (stats.find((s) => s.stat_id === id)?.rows || [])) top.push({ key: String(r.rating_key || r.grandparent_rating_key), type: id === 'top_tv' ? 'tv' : 'movie', title: r.title, plays: r.total_plays, sub: `${r.total_plays} play${r.total_plays === 1 ? '' : 's'}` });
    top.sort((a, b) => b.plays - a.plays);
    for (const x of [...recent, ...top]) x.id = await toTmdb(x.key);
    // Pictures: the wide background from your library (Radarr/Sonarr), else Plex's own artwork through Tautulli
    const [movies, series] = await Promise.all([call('radarr', '/api/v3/movie').catch(() => []), call('sonarr', '/api/v3/series').catch(() => [])]);
    const fan = (x) => x.images?.find((i) => i.coverType === 'fanart')?.remoteUrl || null;
    const wide = new Map([...movies.map((m) => [`movie:${m.tmdbId}`, fan(m)]), ...series.map((t) => [`tv:${t.tmdbId}`, fan(t)])]);
    for (const x of [...recent, ...top]) x.art = (x.id && wide.get(`${x.type}:${x.id}`)) || `/api/watched/art?key=${x.key}`;
    return { recent, top: top.slice(0, 12) };
  }
  async function watchedArt(req, res) {
    const key = String(req.query.key || '');
    if (!/^\d{1,10}$/.test(key)) return res.status(400).end();
    const u = new URL(cfg.tautulli.url + '/api/v2');
    for (const [k, v] of Object.entries({ apikey: cfg.tautulli.key, cmd: 'pms_image_proxy', img: `/library/metadata/${key}/art`, rating_key: key, width: 780, height: 439, fallback: 'art' })) u.searchParams.set(k, v);
    const r = await fetch(u, { signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!r?.ok) return res.status(404).end();
    res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg'); res.set('Cache-Control', 'private, max-age=86400');
    res.send(Buffer.from(await r.arrayBuffer()));
  }

  // ---------- What Cleanuparr removed ----------
  async function cleanups() {
    const d = await call('cleanuparr', '/api/events', { query: { pageSize: 60 } });
    const parse = (x) => { try { return typeof x === 'string' ? JSON.parse(x) : x || {}; } catch { return {}; } };
    return (d.items || []).map((e) => {
      const data = parse(e.data), type = String(e.eventType || '');
      return { at: Date.parse(e.timestamp || e.createdAt || 0) || null, type, removed: /Deleted|Cleaned|MarkedForDeletion/.test(type), name: data.itemName || data.downloadName || data.name || data.title || '',
        reason: e.message || type.replace(/([a-z])([A-Z])/g, '$1 $2'), severity: e.severity };
    }).filter((e) => e.removed || /Strike|Malware|Blocked/i.test(e.type)).slice(0, 40);
  }

  // ---------- Games ----------
  const sizeOf = async (p) => { const st = await fs.stat(p).catch(() => null); if (!st) return 0; if (!st.isDirectory()) return st.size; let t = 0; for (const e of await fs.readdir(p).catch(() => [])) t += await sizeOf(path.join(p, e)); return t; };
  async function filesIn(p, out = [], depth = 0) {
    const st = await fs.stat(p).catch(() => null); if (!st) return out;
    if (!st.isDirectory()) { out.push(p); return out; }
    if (depth > 4 || out.length > 400) return out;
    for (const e of await fs.readdir(p).catch(() => [])) await filesIn(path.join(p, e), out, depth + 1);
    return out;
  }
  async function scans() {
    const dir = path.join(SCANNER, 'results'), out = {};
    for (const f of await fs.readdir(dir).catch(() => [])) if (f.endsWith('.json')) { const j = await fs.readFile(path.join(dir, f), 'utf8').then(JSON.parse).catch(() => null); if (j?.name) out[j.name] = j; }
    return out;
  }
  async function games() {
    const root = path.join(MEDIA, 'media', 'games'), res = await scans(), list = [];
    const queued = new Set((await fs.readdir(path.join(SCANNER, 'queue')).catch(() => [])).map((f) => f.replace(/\.json$/, '')));
    for (const e of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
      // ROMs (RomM) and GameVault's folder are libraries, not downloads
      if (e.name.startsWith('.') || ['roms', 'bios', 'gamevault'].includes(e.name.toLowerCase()) || !e.isDirectory() && /\.md$/i.test(e.name)) continue;
      const full = path.join(root, e.name), st = await fs.stat(full);
      const files = await filesIn(full);
      const scan = res[e.name] || null;
      list.push({ name: e.name, size: await sizeOf(full), added: st.mtimeMs, archives: files.filter((f) => ARCHIVE.test(f)).length, setup: files.some((f) => /setup.*\.exe$/i.test(f)),
        programs: files.filter((f) => DANGEROUS.test(f)).length, scan: scan ? { status: scan.status, at: scan.at, threats: scan.threats || null } : { status: [...queued].some((q) => q.startsWith(safeName(e.name))) ? 'queued' : 'none' } });
    }
    return list.sort((a, b) => b.added - a.added);
  }
  const safeName = (n) => String(n).replace(/[^\w.-]+/g, '_').slice(0, 80);
  async function requestScan(name) {
    const root = path.join(MEDIA, 'media', 'games');
    const full = path.resolve(root, name);
    if (!full.startsWith(root + path.sep)) throw Object.assign(new Error('Bad name.'), { status: 400 });
    await fs.stat(full).catch(() => { throw Object.assign(new Error("That game isn't there any more."), { status: 404 }); });
    // The Windows task reads this. The path it gets is always inside the media folder's games folder, and the task checks that again.
    await fs.mkdir(path.join(SCANNER, 'queue'), { recursive: true });
    const host = `${HOST_DATA}\\media\\games\\${name.replace(/\//g, '\\')}`;
    await fs.writeFile(path.join(SCANNER, 'queue', `${safeName(name)}.json`), JSON.stringify({ name, path: host, at: Date.now() }));
    return { ok: true };
  }

  // ---------- VPN ----------
  // Cached for a minute: every download asks, and a missing container makes the DNS lookup slow
  let vpnSeen = null;
  async function vpn() {
    if (vpnSeen && Date.now() - vpnSeen.at < 60000) return vpnSeen.v;
    const through = /gluetun/i.test(cfg.qbit.url);
    const up = await Promise.race([dns.lookup('gluetun').then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 800))]);
    const v = { on: through && up, container: up, routed: through };
    vpnSeen = { at: Date.now(), v }; return v;
  }

  // ---------- Background checks, every minute ----------
  const handled = new Set(), finished = new Set(), notified = {};
  let seenResults = null, firstPass = true;
  async function tick() {
    let ts;
    try { ts = await qbit('/api/v2/torrents/info'); } catch { return; }
    for (const t of ts) {
      // 1. Movies, music, anime and the rest never get programs: those files are set to "don't download"
      if (!GAME_CATS.includes(t.category) && !handled.has(t.hash)) {
        const files = await qbit(`/api/v2/torrents/files?hash=${t.hash}`).catch(() => null);
        if (files?.length) {
          handled.add(t.hash);
          const bad = files.map((f, i) => ({ f, i: f.index ?? i })).filter(({ f }) => DANGEROUS.test(f.name));
          const live = bad.filter(({ f }) => f.priority !== 0);
          if (live.length) await qbit('/api/v2/torrents/filePrio', { method: 'POST', form: { hash: t.hash, id: live.map((b) => b.i).join('|'), priority: '0' } }).catch((e) => log('filePrio:', e.message));
          if (bad.length && bad.length === files.length) {
            await qbit('/api/v2/torrents/stop', { method: 'POST', form: { hashes: t.hash } }).catch(() => qbit('/api/v2/torrents/pause', { method: 'POST', form: { hashes: t.hash } }).catch(() => {}));
            notify({ title: 'Fake download stopped', message: `"${t.name}" only contained programs, so Radiant stopped it. Delete it from Downloads.`, tags: ['no_entry'], priority: 4, kind: 'safety' });
          } else if (live.length && !firstPass) notify({ title: 'Programs skipped', message: `${live.length} program file${live.length > 1 ? 's' : ''} in "${t.name}" won't be downloaded.`, tags: ['shield'], kind: 'safety' });
        }
      }
      // 2. Finished downloads Radarr, Sonarr and Lidarr don't announce, and games go to the virus scan
      if (t.progress >= 1 && !finished.has(t.hash)) {
        finished.add(t.hash);
        if (firstPass) continue;
        if (t.category === 'games') {
          const name = String(t.content_path || '').replace(/^\/data\/media\/games\/?/, '').split('/')[0];
          if (name) await requestScan(name).catch((e) => log('scan request:', e.message));
          notify({ title: 'Game downloaded', message: `${t.name} is done. Microsoft Defender is checking it now.`, tags: ['video_game'], kind: 'download' });
        } else if (['music', 'audiobooks', 'books'].includes(t.category)) notify({ title: 'Download finished', message: t.name, tags: ['white_check_mark'], kind: 'download' });
      }
    }
    firstPass = false;
    // 3. Scan results from the Windows task
    const res = await scans();
    if (seenResults) for (const [name, r] of Object.entries(res)) if (!seenResults[name] || seenResults[name].at !== r.at) {
      notify(r.status === 'clean' ? { title: 'Game is clean', message: `Microsoft Defender found nothing in ${name}.`, tags: ['white_check_mark'], kind: 'scan' }
        : r.status === 'threat' ? { title: 'Threat found in a game', message: `Microsoft Defender found ${r.threats || 'a threat'} in ${name} and dealt with it. Don't run this game.`, tags: ['rotating_light'], priority: 5, kind: 'scan' }
          : { title: 'Game scan failed', message: `Couldn't scan ${name}: ${r.error || 'unknown error'}.`, tags: ['warning'], kind: 'scan' });
    }
    seenResults = res;
    // 4. Low disk space is watched in stack.js (warns below 30 GB)
  }
  let timer = null;
  function start() { if (!timer) { timer = setInterval(() => tick().catch((e) => log('checks:', e.message)), 60000); setTimeout(() => tick().catch(() => {}), 5000); } }

  return { musicLibrary, musicLookup, musicAdd, subtitles, watched, watchedArt, cleanups, games, requestScan, vpn, start, trust };
}

// Newer helpers: the game library (RomM), disk health (Scrutiny), and music filing (Beets).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const env = (k, d = '') => (process.env[k] ?? d).trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// Systems RomM can play in the browser (EmulatorJS)
const PLAYABLE = new Set(['nes', 'snes', 'n64', 'gb', 'gbc', 'gba', 'nds', 'psx', 'psp', 'genesis', 'sms', 'gamegear', 'segacd', 'sega32', 'saturn', 'atari2600', 'atari7800', 'lynx', 'jaguar', 'tg16', 'pce', 'neogeopocket', 'neogeopocketcolor', 'wonderswan', 'wonderswan-color', 'virtualboy', 'arcade', 'neogeoaes', 'neogeomvs', 'colecovision', '3do', 'pc-fx', 'c64', 'amiga', 'msx', 'zxs']);

export default function stack({ qbit, call, notify, log = console.log }) {
  // ---------- RomM ----------
  const R = { url: env('ROMM_URL', 'http://romm:8080'), user: env('ROMM_USER'), pass: env('ROMM_PASSWORD') };
  async function romm(p) {
    if (!R.user) throw fail(503, "RomM isn't connected to Radiant yet (ROMM_USER and ROMM_PASSWORD).");
    const r = await fetch(R.url + p, { headers: { Authorization: 'Basic ' + Buffer.from(`${R.user}:${R.pass}`).toString('base64') }, signal: AbortSignal.timeout(20000) })
      .catch(() => { throw fail(502, "Couldn't reach RomM."); });
    if (!r.ok) throw fail(r.status, `RomM: ${(await r.text()).slice(0, 160)}`);
    return r.json();
  }
  async function gameLibrary() {
    const [platforms, roms] = await Promise.all([romm('/api/platforms'), romm('/api/roms?limit=500&order_by=name&order_dir=asc')]);
    const items = roms.items || roms;
    return {
      platforms: platforms.filter((p) => p.rom_count > 0).map((p) => ({ id: p.id, slug: p.slug, name: p.display_name || p.custom_name || p.name, count: p.rom_count, logo: p.url_logo || null }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      games: items.map((g) => ({
        id: g.id, name: g.name || g.fs_name_no_ext, platform: g.platform_display_name || g.platform_slug, platformId: g.platform_id, slug: g.platform_slug,
        cover: g.path_cover_small ? `/api/games/cover?p=${encodeURIComponent(g.path_cover_small)}` : null, size: g.fs_size_bytes || 0,
        year: g.metadatum?.first_release_date ? new Date(g.metadatum.first_release_date).getFullYear() : null,
        playable: PLAYABLE.has(g.platform_slug), matched: !!(g.igdb_id || g.ss_id || g.moby_id || g.launchbox_id || g.hasheous_id),
      })),
      empty: !items.length,
    };
  }
  async function gameCover(p, res) {
    if (!/^\/assets\/romm\/resources\/[\w/.\-%]+$/.test(String(p || '').split('?')[0])) return res.status(400).end();
    const r = await fetch(R.url + p, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return res.status(r.status).end();
    res.set('Cache-Control', 'public, max-age=604800').type(r.headers.get('content-type') || 'image/webp').send(Buffer.from(await r.arrayBuffer()));
  }
  const rommReady = () => !!R.user;

  // ---------- Scrutiny ----------
  const SC = env('SCRUTINY_URL', 'http://scrutiny:8080');
  async function disks() {
    const [sum, free] = await Promise.all([
      fetch(SC + '/api/summary', { signal: AbortSignal.timeout(8000) }).then((r) => r.json()).catch(() => null),
      qbit('/api/v2/sync/maindata?rid=0').then((m) => m.server_state?.free_space_on_disk ?? null).catch(() => null),
    ]);
    const list = Object.values(sum?.data?.summary || {}).map(({ device: d, smart: s }) => ({
      id: d.wwn || d.scrutiny_uuid || d.device_name, name: d.model_name || d.device_name, device: d.device_name, protocol: d.device_protocol,
      // Scrutiny: 0 = passed; 1 = SMART failed; 2 = Scrutiny's own checks failed; 3 = both
      health: !d.device_status ? 'good' : 'failing', reason: d.device_status ? ['', 'The disk itself reports a failure', 'Scrutiny sees warning signs', 'The disk and Scrutiny both report failures'][d.device_status] || 'Problems reported' : null,
      temp: s?.temp ?? null, hours: s?.power_on_hours ?? null, capacity: d.capacity || null, seen: s?.collector_date || null,
    }));
    return { disks: list, free, collector: list.length ? list.map((x) => x.seen).sort().pop() : null, ok: !!sum };
  }

  // ---------- Beets (music Radiant sent straight to qBittorrent) ----------
  const QUEUE = path.resolve(env('BEETS_QUEUE', '/beets-queue'));
  const STATE = path.join(DATA, 'beets.json');
  let filed = null;
  const loadFiled = async () => (filed ??= await fs.readFile(STATE, 'utf8').then(JSON.parse).catch(() => ({})));
  async function fileMusic(t) {
    await loadFiled();
    if (filed[t.hash]) return;
    const id = crypto.createHash('sha1').update(t.hash).digest('hex').slice(0, 16);
    await fs.mkdir(QUEUE, { recursive: true });
    await fs.writeFile(path.join(QUEUE, `${id}.json`), JSON.stringify({ path: t.content_path, name: t.name }));
    filed[t.hash] = { id, state: 'queued', name: t.name, at: Date.now() };
    await fs.writeFile(STATE, JSON.stringify(filed));
  }
  async function beetsResults() {
    await loadFiled();
    let changed = false;
    for (const [hash, f] of Object.entries(filed)) {
      if (f.state !== 'queued') continue;
      const res = await fs.readFile(path.join(QUEUE, `${f.id}.result.json`), 'utf8').then(JSON.parse).catch(() => null);
      if (!res) continue;
      Object.assign(f, { state: res.ok ? 'filed' : 'unmatched', result: res }); changed = true;
      await fs.rm(path.join(QUEUE, `${f.id}.result.json`)).catch(() => {});
      if (res.ok) {
        notify({ title: 'Tagged and filed', message: res.already ? `${f.name} was already in your music.` : `${res.artist} – ${res.album} is in your music, with artwork.`, tags: ['musical_note'], kind: 'download' });
        await call('lidarr', '/api/v1/command', { method: 'POST', body: { name: 'RescanFolders' } }).catch(() => {});
        await navidromeScan().catch(() => {});
      } else notify({ title: "Music couldn't be matched", message: `${f.name}: ${res.reason}`, tags: ['grey_question'], kind: 'download' });
      filed[hash] = f;
    }
    if (changed) await fs.writeFile(STATE, JSON.stringify(filed));
  }
  async function navidromeScan() {
    const u = env('NAVIDROME_USER'), p = env('NAVIDROME_PASSWORD');
    if (!u || !p) return;
    const salt = crypto.randomBytes(6).toString('hex'), tok = crypto.createHash('md5').update(p + salt).digest('hex');
    await fetch(`${env('NAVIDROME_URL', 'http://navidrome:4533')}/rest/startScan?u=${encodeURIComponent(u)}&t=${tok}&s=${salt}&v=1.16.1&c=radiant&f=json`, { signal: AbortSignal.timeout(10000) });
  }
  async function musicStatus() { await loadFiled(); return Object.fromEntries(Object.entries(filed).map(([h, f]) => [h, { state: f.state, reason: f.result?.reason || null, album: f.result?.album ? `${f.result.artist} – ${f.result.album}` : null }])); }
  async function refileMusic(hash) {
    await loadFiled();
    if (!/^[a-f0-9]{40}$/i.test(hash)) throw fail(400, 'Bad id.');
    delete filed[hash]; await fs.writeFile(STATE, JSON.stringify(filed));
    const [t] = await qbit(`/api/v2/torrents/info?hashes=${hash}`);
    if (!t || t.progress < 1) throw fail(409, 'That download isn\'t finished.');
    await fileMusic(t);
    return { ok: true };
  }

  // ---------- Background: hand finished music to Beets; warn about disks ----------
  const seen = new Set(); let first = true; const warned = {};
  async function tick() {
    const ts = await qbit('/api/v2/torrents/info?category=music').catch(() => []);
    for (const t of ts) {
      if (t.progress < 1 || seen.has(t.hash)) continue;
      seen.add(t.hash);
      // Only downloads that finish from now on (and any never handed over) go to Beets
      if (!String(t.content_path || '').startsWith('/data/torrents/music/')) continue;
      await loadFiled();
      if (!filed[t.hash] && (!first || Date.now() / 1000 - (t.completion_on || 0) < 3600)) await fileMusic(t).catch((e) => log('beets queue:', e.message));
    }
    first = false;
    await beetsResults().catch((e) => log('beets results:', e.message));
    // Disks: Scrutiny sends its own SMART alerts to ntfy; Radiant adds "D: below 30 GB"
    const d = await disks().catch(() => null);
    if (d?.free != null && d.free < 30 * 1024 ** 3 && Date.now() - (warned.space || 0) > 12 * 3600e3) {
      warned.space = Date.now();
      notify({ title: 'Disk space low', message: `${(d.free / 1024 ** 3).toFixed(1)} GB left on D:. Downloads stop at 10 GB free.`, tags: ['floppy_disk'], priority: 4, kind: 'disk' });
    }
    for (const x of d?.disks || []) if (x.health !== 'good' && Date.now() - (warned[x.id] || 0) > 24 * 3600e3) {
      warned[x.id] = Date.now();
      notify({ title: 'Disk problem', message: `${x.name}: ${x.reason}. Back up what matters.`, tags: ['rotating_light'], priority: 5, kind: 'disk' });
    }
  }
  let timer = null;
  const begin = () => { if (!timer) { timer = setInterval(() => tick().catch((e) => log('stack:', e.message)), 60000); setTimeout(() => tick().catch(() => {}), 8000); } };

  return { gameLibrary, gameCover, rommReady, disks, musicStatus, refileMusic, begin };
}

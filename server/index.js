// Radiant backend: serves the app and talks to the Media Stack services.
// API keys stay here on the server; the browser never sees them.
import express from 'express';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as mock from './mock.js';
import * as updater from './updater.js';
import * as media from './media.js';
import titles from './titles.js';
import indexerKit, { CATEGORIES as IX_CATS } from './indexers.js';
import extrasKit, { trust } from './extras.js';
import * as notes from './notify.js';
import authKit, { guestMay, FOLDERS, LIBRARIES } from './auth.js';
import shareKit from './share.js';
import jellyfinKit from './jellyfin.js';
import pickerKit, { isPack, isBook } from './picker.js';
import stackKit from './stack.js';
import setupKit from './setup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = (k, d = '') => (process.env[k] ?? d).trim();
const MOCK = env('MOCK') === '1';

const cfg = {
  password: env('RADIANT_PASSWORD'),
  secret: env('RADIANT_SECRET') || crypto.createHash('sha256').update('radiant:' + env('RADIANT_PASSWORD')).digest('hex'),
  seerr: { url: env('SEERR_URL', 'http://seerr:5055'), key: env('SEERR_API_KEY') },
  radarr: { url: env('RADARR_URL', 'http://radarr:7878'), key: env('RADARR_API_KEY') },
  sonarr: { url: env('SONARR_URL', 'http://sonarr:8989'), key: env('SONARR_API_KEY') },
  prowlarr: { url: env('PROWLARR_URL', 'http://prowlarr:9696'), key: env('PROWLARR_API_KEY') },
  qbit: { url: env('QBIT_URL', 'http://qbittorrent:8080'), user: env('QBIT_USER'), pass: env('QBIT_PASS') },
  plex: { url: env('PLEX_URL', 'http://plex:32400') },
  jellyfin: { url: env('JELLYFIN_URL', 'http://jellyfin:8096') },
  lidarr: { url: env('LIDARR_URL', 'http://lidarr:8686'), key: env('LIDARR_API_KEY') },
  bazarr: { url: env('BAZARR_URL', 'http://bazarr:6767'), key: env('BAZARR_API_KEY') },
  cleanuparr: { url: env('CLEANUPARR_URL', 'http://cleanuparr:11011'), key: env('CLEANUPARR_API_KEY') },
  tautulli: { url: env('TAUTULLI_URL', 'http://tautulli:8181'), key: env('TAUTULLI_API_KEY') },
  plexToken: env('PLEX_TOKEN'),
  adminName: env('RADIANT_ADMIN_USER', 'admin'),
  guestPort: Number(env('GUEST_PORT', '3001')),
  tailscale: env('TAILSCALE_HOST'),
};

// Services shown on the Services page. `port` is used to build the link the browser opens.
const SERVICES = [
  { id: 'plex', name: 'Plex', role: 'Streaming', port: 32400, path: '/web', health: () => ping(cfg.plex.url + '/identity') },
  { id: 'jellyfin', name: 'Jellyfin', role: 'Streaming', port: 8096, path: '/', health: () => ping(cfg.jellyfin.url + '/System/Info/Public') },
  { id: 'seerr', name: 'Seerr', role: 'Requests', port: 5055, path: '/', health: () => ping(cfg.seerr.url + '/api/v1/status') },
  { id: 'radarr', name: 'Radarr', role: 'Movies', port: 7878, path: '/', health: () => ping(cfg.radarr.url + '/ping') },
  { id: 'sonarr', name: 'Sonarr', role: 'Shows', port: 8989, path: '/', health: () => ping(cfg.sonarr.url + '/ping') },
  { id: 'prowlarr', name: 'Prowlarr', role: 'Indexers', port: 9696, path: '/', health: () => ping(cfg.prowlarr.url + '/ping') },
  { id: 'qbittorrent', name: 'qBittorrent', role: 'Downloads', port: 8080, path: '/', health: () => ping(cfg.qbit.url + '/api/v2/app/version', [200, 401, 403]) },
  { id: 'flaresolverr', name: 'FlareSolverr', role: 'Indexer helper', port: 8191, path: '/', health: () => ping(env('FLARESOLVERR_URL', 'http://flaresolverr:8191') + '/') },
  { id: 'lidarr', name: 'Lidarr', role: 'Music', port: 8686, path: '/', health: () => ping(cfg.lidarr.url + '/ping') },
  { id: 'navidrome', name: 'Navidrome', role: 'Music streaming', port: 4533, path: '/', health: () => ping(env('NAVIDROME_URL', 'http://navidrome:4533') + '/ping') },
  { id: 'bazarr', name: 'Bazarr', role: 'Subtitles', port: 6767, path: '/', health: () => ping(cfg.bazarr.url + '/api/system/ping') },
  { id: 'cleanuparr', name: 'Cleanuparr', role: 'Queue cleanup', port: 11011, path: '/', health: () => ping(cfg.cleanuparr.url + '/health') },
  { id: 'tautulli', name: 'Tautulli', role: 'Plex statistics', port: 8181, path: '/', health: () => ping(cfg.tautulli.url + '/status') },
  { id: 'ntfy', name: 'ntfy', role: 'Notifications', port: 8090, path: '/', health: () => ping(env('NTFY_URL', 'http://ntfy:80') + '/v1/health') },
  { id: 'recyclarr', name: 'Recyclarr', role: 'Quality profiles', port: null, path: '/', health: () => ping(env('RECYCLARR_URL', 'http://recyclarr:7983') + '/health') },
  { id: 'unpackerr', name: 'Unpackerr', role: 'Extracts archives', port: null, path: '/', health: () => ping(env('UNPACKERR_URL', 'http://unpackerr:5656') + '/', [200, 401, 403]) },
  { id: 'authelia', name: 'Authelia', role: 'Sign-in for admin apps', port: 9091, path: '/', health: () => ping(env('AUTHELIA_URL', 'http://authelia:9091') + '/api/health') },
  { id: 'wizarr', name: 'Wizarr', role: 'Invites', port: 5690, path: '/', health: () => ping(env('WIZARR_URL', 'http://wizarr:5690') + '/login', [200, 302]) },
  { id: 'beets', name: 'Beets', role: 'Music tagging', port: null, path: '/', health: () => ping(env('BEETS_URL', 'http://beets:8337') + '/') },
  { id: 'shoko', name: 'Shoko', role: 'Anime identification', port: 8111, path: '/', health: () => ping(env('SHOKO_URL', 'http://shoko:8111') + '/api/v3/Init/Status') },
  { id: 'romm', name: 'RomM', role: 'Game library', port: 8095, path: '/', health: () => ping(env('ROMM_URL', 'http://romm:8080') + '/api/heartbeat') },
  { id: 'gamevault', name: 'GameVault', role: 'PC game library', port: 8085, path: '/', health: () => ping(env('GAMEVAULT_URL', 'http://gamevault:8080') + '/api/status', [200, 401]) },
  { id: 'scrutiny', name: 'Scrutiny', role: 'Disk health', port: 8082, path: '/', health: () => ping(env('SCRUTINY_URL', 'http://scrutiny:8080') + '/api/health') },
];
// Admin apps answer only on the PC itself; other devices reach them through the gateway (Authelia) over Tailscale
const GATED = new Set(['radarr', 'sonarr', 'lidarr', 'prowlarr', 'qbittorrent', 'bazarr', 'cleanuparr', 'tautulli', 'scrutiny', 'authelia']);
const linkFor = (s) => {
  if (!s.port) return null;
  if (cfg.tailscale) return `https://${cfg.tailscale}:${s.port}${s.path === '/' ? '/' : s.path}`;
  return GATED.has(s.id) ? `http://localhost:${s.port}${s.path}` : null; // null: the browser builds it from the address it used
};

async function ping(url, okCodes = null) {
  const t = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const ok = okCodes ? okCodes.includes(r.status) : r.status < 500;
    return { up: ok, ms: Date.now() - t };
  } catch { return { up: false, ms: null }; }
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function call(svc, p, { method = 'GET', body, query, timeout } = {}) {
  const s = cfg[svc];
  if (!s.key) throw new HttpError(503, `${svc} isn't connected to Radiant yet (no API key).`);
  const u = new URL(s.url + p);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') u.searchParams.set(k, v);
  const r = await fetch(u, {
    method,
    headers: { 'X-Api-Key': s.key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout || (method === 'GET' && p.includes('search') ? 90000 : 20000)),
  }).catch((e) => { throw new HttpError(502, e?.name === 'TimeoutError' ? `${svc} took too long to answer.` : `Couldn't reach ${svc}.`); });
  const text = await r.text();
  if (!r.ok) {
    let msg = text; try { msg = JSON.parse(text).message || msg; } catch {}
    throw new HttpError(r.status, `${svc}: ${String(msg).slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : null;
}

// ---- qBittorrent (cookie login) ----
// Newer qBittorrent names its cookie QBT_SID_<port>; older versions use SID. Keep the whole name=value pair.
let qbitCookie = null;
async function qbit(p, { method = 'GET', form } = {}, retry = true) {
  const headers = { Referer: cfg.qbit.url };
  if (qbitCookie) headers.Cookie = qbitCookie;
  let body;
  if (form instanceof FormData) body = form;
  else if (form) { body = new URLSearchParams(form); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  const r = await fetch(cfg.qbit.url + p, { method, headers, body, signal: AbortSignal.timeout(20000) })
    .catch(() => { throw new HttpError(502, "Couldn't reach qBittorrent."); });
  if (r.status === 403 && retry) { await qbitLogin(); return qbit(p, { method, form }, false); }
  if (!r.ok) throw new HttpError(r.status, `qBittorrent: ${(await r.text()).slice(0, 200)}`);
  const ct = r.headers.get('content-type') || '';
  return ct.includes('json') ? r.json() : r.text();
}
async function qbitLogin() {
  const r = await fetch(cfg.qbit.url + '/api/v2/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: cfg.qbit.url },
    body: new URLSearchParams({ username: cfg.qbit.user, password: cfg.qbit.pass }),
  }).catch(() => { throw new HttpError(502, "Couldn't reach qBittorrent."); });
  const sid = (r.headers.get('set-cookie') || '').match(/(?:QBT_)?SID(?:_\d+)?=[^;]+/);
  if (!sid) throw new HttpError(401, 'qBittorrent login failed. Check QBIT_USER and QBIT_PASS.');
  qbitCookie = sid[0];
}

// ---- app ----
const app = express();
app.disable('x-powered-by');
app.use(compression({ filter: (req, res) => !req.path.startsWith('/api/stream') && !req.path.endsWith('/progress') && compression.filter(req, res) }));
app.use(express.json());
app.use(cookieParser());

const users = authKit({ secret: cfg.secret, password: cfg.password, adminName: cfg.adminName, mock: MOCK });
// Behind Tailscale Serve and Docker, the address and https come from the proxy
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
const onGuestPort = (req) => req.socket.localPort === cfg.guestPort;
const cookie = (res, user) => res.cookie('radiant', users.issue(user), { httpOnly: true, sameSite: 'lax', secure: res.req.secure, maxAge: 1000 * 60 * 60 * 24 * 30 });

app.get('/api/session', async (req, res) => {
  const u = await users.who(req);
  const guestDoor = onGuestPort(req);
  res.json({ authed: !!u && (!guestDoor || u.role === 'guest'), role: u?.role || null, name: u?.name || null, libraries: u?.libraries || null, expires: u?.expires || null, configured: !!cfg.password || MOCK, guestDoor, setup: MOCK ? null : await setup.pending().catch(() => null) });
});
const attempts = new Map();
const tooMany = (req) => { const now = Date.now(); const a = (attempts.get(req.ip) || []).filter((t) => now - t < 10 * 60 * 1000); attempts.set(req.ip, a); return a.length >= 10; };
const missed = (req) => attempts.get(req.ip)?.push(Date.now());
app.post('/api/login', async (req, res) => {
  if (tooMany(req)) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });
  const u = await users.login(req.body?.name, String(req.body?.password || ''));
  // The guest address only lets guests in
  if (!u || (onGuestPort(req) && u.role !== 'guest')) { missed(req); return res.status(401).json({ error: u ? 'This address is for guests. Use your usual Radiant address.' : req.body?.name ? 'That name or password is not right.' : 'That password is not right.' }); }
  cookie(res, u);
  res.json({ ok: true, role: u.role });
});
app.post('/api/logout', (req, res) => { res.clearCookie('radiant'); res.json({ ok: true }); });
// Opening an invite link: pick a name and a password
app.get('/api/join/:code', async (req, res) => { const i = await users.inviteInfo(req.params.code); return i ? res.json({ ...i, names: i.libraries.map((l) => LIBRARIES[l]) }) : res.status(410).json({ error: 'This invite link has expired or was already used.' }); });
app.post('/api/join', async (req, res) => {
  if (tooMany(req)) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });
  try { const u = await users.join(String(req.body?.code || ''), req.body?.name, req.body?.password); cookie(res, u); res.json({ ok: true, role: u.role }); }
  catch (e) { missed(req); res.status(e.status || 500).json({ error: e.message }); }
});

// Every other API route: signed in, and guests only where GUEST_ROUTES allows. Checked here, on the server.
app.use('/api', async (req, res, next) => {
  const u = await users.who(req);
  if (!u) return res.status(401).json({ error: 'Sign in first.' });
  req.user = u;
  if ((u.role !== 'admin' || onGuestPort(req)) && !guestMay(req.method, req.originalUrl.split('?')[0])) return res.status(403).json({ error: 'Guests can only watch. Ask the owner if you need more.' });
  if (onGuestPort(req) && u.role !== 'guest') return res.status(403).json({ error: 'This address is for guests.' });
  next();
});
app.get('/api/me', (req, res) => res.json({ name: req.user.name, role: req.user.role, libraries: req.user.role === 'guest' ? req.user.libraries : Object.keys(LIBRARIES), expires: req.user.expires || null }));
const isGuest = (req) => req.user?.role === 'guest';
// The folders a guest may play from
const guestFile = (req, rel) => {
  if (!isGuest(req)) return true;
  const f = String(rel || '').replace(/^\/+/, '');
  return (req.user.libraries || []).some((l) => (FOLDERS[l] || []).some((d) => f.startsWith(d + '/')));
};

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).then((d) => res.json(d)).catch((e) => {
  res.status(e.status || 500).json({ error: e.message || 'Something went wrong.' });
});

// Updates
app.get('/api/update', wrap(async (req) => (MOCK ? mock.update() : req.query.check ? updater.check(true) : updater.check())));
app.get('/api/update/status', wrap(async () => (MOCK ? mock.update() : updater.status())));
app.post('/api/update', wrap(async () => (MOCK ? mock.update() : updater.apply())));
app.post('/api/update/auto', wrap(async (req) => (MOCK ? mock.update() : updater.setAuto(req.body?.on))));

// Services status
app.get('/api/services', wrap(async () => {
  if (MOCK) return mock.services(SERVICES).map((x) => { const s = SERVICES.find((y) => y.id === x.id); return { ...x, href: linkFor(s), gated: GATED.has(x.id) }; });
  const out = await Promise.all(SERVICES.map(async (s) => ({ id: s.id, name: s.name, role: s.role, port: s.port, path: s.path, href: linkFor(s), gated: GATED.has(s.id), ...(await s.health()) })));
  return out;
}));

// Discover (Seerr → TMDB)
const tmdbItem = (r) => ({
  id: r.id, type: r.mediaType || (r.title ? 'movie' : 'tv'),
  title: r.title || r.name, year: (r.releaseDate || r.firstAirDate || '').slice(0, 4),
  poster: r.posterPath ? `https://image.tmdb.org/t/p/w500${r.posterPath}` : null,
  backdrop: r.backdropPath ? `https://image.tmdb.org/t/p/w1280${r.backdropPath}` : null,
  overview: r.overview, rating: r.voteAverage, status: r.mediaInfo?.status ?? null,
});
// Discovery lists barely change, so they're kept for ten minutes. Anything that changes a title's status clears them.
const kept = new Map();
async function keep(key, get) {
  const had = kept.get(key);
  if (had && Date.now() - had.at < 10 * 60 * 1000) return had.value;
  const value = await get();
  if (kept.size > 300) kept.clear();
  kept.set(key, { at: Date.now(), value });
  return value;
}
const forgetLists = () => kept.clear();
app.get('/api/trending', wrap(async () => {
  if (MOCK) return mock.trending();
  return keep('trending', async () => (await call('seerr', '/api/v1/discover/trending')).results.filter((r) => r.mediaType !== 'person').map(tmdbItem).filter((x) => x.poster && x.backdrop));
}));
app.get('/api/similar/:type/:id', wrap(async (req) => {
  const type = req.params.type === 'tv' ? 'tv' : 'movie', id = Number(req.params.id);
  if (MOCK) return mock.discover(type === 'tv' ? 'tv' : 'movies').slice(3, 12);
  return keep(`similar:${type}:${id}`, async () => (await call('seerr', `/api/v1/${type}/${id}/recommendations`)).results.map((r) => tmdbItem({ mediaType: type, ...r })).filter((x) => x.poster));
}));
app.get('/api/discover/:type', wrap(async (req) => {
  const type = req.params.type === 'tv' ? 'tv' : 'movies';
  if (MOCK) return Number(req.query.page || 1) > 1 ? [] : mock.discover(type, req.query.genre);
  const keywords = /^[\d,|]{1,40}$/.test(String(req.query.keywords || '')) ? String(req.query.keywords) : undefined;
  return keep(`${type}:${req.query.genre || ''}:${keywords || ''}:${req.query.page || 1}`, async () => {
    const d = await call('seerr', `/api/v1/discover/${type}`, { query: { page: req.query.page || 1, genre: req.query.genre, keywords, sortBy: 'popularity.desc' } });
    return d.results.map(tmdbItem).filter((x) => x.poster);
  });
}));
app.get('/api/search', wrap(async (req) => {
  if (MOCK) return mock.discover('movies').filter((x) => x.title.toLowerCase().includes(String(req.query.q || '').toLowerCase()));
  const d = await call('seerr', '/api/v1/search', { query: { query: req.query.q, page: 1 } });
  const want = req.query.type === 'tv' ? 'tv' : req.query.type === 'movie' ? 'movie' : null;
  return d.results.filter((r) => (r.mediaType === 'movie' || r.mediaType === 'tv') && (!want || r.mediaType === want)).map(tmdbItem);
}));
app.get('/api/details/:type/:id', wrap(async (req) => {
  const type = req.params.type === 'tv' ? 'tv' : 'movie';
  if (MOCK) return mock.details(type, req.params.id);
  const d = await call('seerr', `/api/v1/${type}/${encodeURIComponent(req.params.id)}`);
  return {
    ...tmdbItem({ ...d, mediaType: type }),
    runtime: d.runtime || d.episodeRunTime?.[0] || null,
    genres: (d.genres || []).map((g) => g.name),
    tagline: d.tagline || '',
    seasons: d.numberOfSeasons || null,
    cast: (d.credits?.cast || []).slice(0, 8).map((c) => ({ name: c.name, as: c.character, photo: c.profilePath ? `https://image.tmdb.org/t/p/w185${c.profilePath}` : null })),
    trailer: (d.relatedVideos || []).filter((v) => v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key)).sort((a, b) => (b.type === 'Trailer') - (a.type === 'Trailer')).find((v) => /Trailer|Teaser/.test(v.type))?.key || null,
  };
}));
app.post('/api/request', wrap(async (req) => {
  const { type, id } = req.body || {};
  if (MOCK) return { ok: true };
  const body = { mediaType: type === 'tv' ? 'tv' : 'movie', mediaId: Number(id) };
  if (body.mediaType === 'tv') body.seasons = 'all';
  await call('seerr', '/api/v1/request', { method: 'POST', body });
  forgetLists();
  return { ok: true };
}));

// Prowlarr's download links carry its API key. Take it out before a link goes to the browser;
// /api/grab puts it back on the server.
function withoutKey(link) {
  try { const u = new URL(link); u.searchParams.delete('apikey'); return u.toString(); } catch { return null; }
}

// Indexer search (Prowlarr). Each stream searches its own categories, and only the indexers that carry them.
const CATS = { movies: ['2000'], tv: ['5000'], anime: ['5070'], music: ['3000'], audiobooks: ['3030'], books: ['7000'], games: ['4050', '1000'] };
const IX_FOR = { movies: 'movies', music: 'music', anime: 'anime', games: 'games' };
app.get('/api/releases', wrap(async (req) => {
  const stream = String(req.query.stream || ''), sub = { pc: ['4050'], console: ['1000'] }[stream === 'games' && req.query.sub], cats = sub || CATS[stream] || [];
  if (MOCK) return mock.releases(req.query.q, stream).map((r, i) => (stream === 'games' ? { ...r, ...trust(r) } : stream === 'anime' || stream === 'tv' ? { ...r, title: i % 3 === 0 ? `${r.title.replace(/-GRP\d+$/, '')}.S01-S02.Batch-GRP${i}` : r.title, pack: i % 3 === 0 } : r));
  const query = new URLSearchParams({ query: String(req.query.q || ''), type: 'search', limit: '100' });
  for (const c of cats) query.append('categories', c);
  if (IX_FOR[stream]) { const ids = await ix.forCategory(IX_FOR[stream]).catch(() => []); for (const id of ids) query.append('indexerIds', String(id)); }
  const d = await call('prowlarr', `/api/v1/search?${query}`);
  let out = d.map((r) => ({
    guid: r.guid, indexerId: r.indexerId, title: r.title, indexer: r.indexer, size: r.size,
    seeders: r.seeders ?? null, leechers: r.leechers ?? null, age: r.age, protocol: r.protocol,
    downloadUrl: r.downloadUrl ? withoutKey(r.downloadUrl) : null, magnetUrl: r.magnetUrl?.startsWith('magnet:') ? r.magnetUrl : r.magnetUrl ? withoutKey(r.magnetUrl) : null,
  })).filter((r) => r.protocol === 'torrent');
  if (stream === 'anime' || stream === 'tv') out = out.filter((r) => !isBook(r.title)).map((r) => ({ ...r, pack: isPack(r.title) }));
  if (stream === 'games') out = out.map((r) => ({ ...r, ...trust(r) })).sort((a, b) => (a.trust === 'low') - (b.trust === 'low') || (b.trust === 'known') - (a.trust === 'known') || (b.seeders || 0) - (a.seeders || 0));
  else out.sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
  return out.slice(0, 60);
}));

// Radarr and Sonarr only import downloads of titles they know. Before a hand-picked release is sent,
// make sure the title is there. It is added unmonitored, so nothing else is downloaded for it.
async function ensureTracked(type, tmdbId, anime = false) {
  const id = Number(tmdbId);
  if (!Number.isInteger(id) || id <= 0) return;
  const svc = type === 'tv' ? 'sonarr' : 'radarr';
  // Same quality profile and folder as requests made through Seerr
  const place = async () => {
    const all = await call('seerr', `/api/v1/settings/${svc}`);
    const s = all.find((x) => x.isDefault && !x.is4k) || all[0];
    if (!s) throw new HttpError(503, `Seerr has no ${svc} server set up.`);
    if (anime && svc === 'sonarr' && s.activeAnimeProfileId) return { qualityProfileId: s.activeAnimeProfileId, rootFolderPath: s.activeAnimeDirectory || s.activeDirectory, seriesType: 'anime' };
    if (anime && svc === 'radarr') {
      const p = (await call('radarr', '/api/v3/qualityprofile')).find((x) => /anime/i.test(x.name));
      if (p) return { qualityProfileId: p.id, rootFolderPath: s.activeDirectory };
    }
    return { qualityProfileId: s.activeProfileId, rootFolderPath: s.activeDirectory };
  };
  if (type === 'tv') {
    const tvdbId = (await call('seerr', `/api/v1/tv/${id}`)).externalIds?.tvdbId;
    if (!tvdbId) throw new HttpError(404, "Sonarr can't identify this show, so it couldn't be filed in your library.");
    if ((await call('sonarr', '/api/v3/series', { query: { tvdbId } })).length) return;
    const [show] = await call('sonarr', '/api/v3/series/lookup', { query: { term: `tvdb:${tvdbId}` } });
    if (!show) throw new HttpError(404, "Sonarr can't find this show.");
    await call('sonarr', '/api/v3/series', { method: 'POST', body: { ...show, ...(await place()), monitored: false, seasonFolder: true, addOptions: { monitor: 'none', searchForMissingEpisodes: false, searchForCutoffUnmetEpisodes: false } } });
  } else {
    if ((await call('radarr', '/api/v3/movie', { query: { tmdbId: id } })).length) return;
    const movie = await call('radarr', '/api/v3/movie/lookup/tmdb', { query: { tmdbId: id } });
    await call('radarr', '/api/v3/movie', { method: 'POST', body: { ...movie, ...(await place()), monitored: false, minimumAvailability: 'released', addOptions: { monitor: 'none', searchForMovie: false } } });
  }
}

// A download reserves its full size as soon as it starts, so one that can't fit fills the whole drive.
// 10 GB always stays free, so Windows and the apps keep working.
const gb = (n) => `${(n / 1024 ** 3).toFixed(1)} GB`;
const SPARE = 10 * 1024 ** 3;
async function ensureRoom(bytes) {
  const free = (await qbit('/api/v2/sync/maindata?rid=0')).server_state?.free_space_on_disk;
  if (bytes > 0 && free != null && bytes + SPARE > free) {
    throw new HttpError(507, `Not enough room on D:. This needs ${gb(bytes)} plus 10 GB kept free, and ${gb(free)} is free. Free up ${gb(bytes + SPARE - free)} first.`);
  }
}

// A search result's link: a magnet, or a .torrent fetched through Prowlarr.
// Search results link to Prowlarr's download proxy. Always fetch it from Prowlarr's internal
// address, whatever host the link names, so this can't be used to fetch anything else.
async function fetchRelease(link) {
  if (!link) throw new HttpError(400, 'This release has no download link.');
  if (String(link).startsWith('magnet:')) return { magnet: link };
  const u = new URL(link);
  if (!/\/download\b/.test(u.pathname)) throw new HttpError(400, 'Unexpected download link.');
  u.searchParams.set('apikey', cfg.prowlarr.key);
  const internal = new URL(u.pathname + u.search, cfg.prowlarr.url);
  const r = await fetch(internal, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const loc = r.headers.get('location') || '';
  if (loc.startsWith('magnet:')) return { magnet: loc };
  if (!r.ok) throw new HttpError(502, `The indexer didn't return a torrent (${r.status}).`);
  return { torrent: Buffer.from(await r.arrayBuffer()) };
}

// Send a release to qBittorrent
const QCATS = { movies: 'radarr', tv: 'sonarr', music: 'music', audiobooks: 'audiobooks', books: 'books', games: 'games' };
app.post('/api/grab', wrap(async (req) => {
  const { downloadUrl, magnetUrl, stream, size, tmdbId, mediaType, vpnOk } = req.body || {};
  // Without the VPN, the person confirms once per session in the app; the server checks that they did
  const v = MOCK ? { on: false } : await more.vpn();
  if (!v.on && !vpnOk) throw new HttpError(428, 'The VPN is off. Confirm that you want to download without it.');
  if (MOCK) return { ok: true };
  await ensureRoom(Number(size));
  const anime = stream === 'anime', kind = stream === 'tv' || (anime && mediaType !== 'movie') ? 'tv' : 'movie';
  if (stream === 'movies' || stream === 'tv' || (anime && tmdbId)) await ensureTracked(kind, tmdbId, anime);
  const category = anime ? (kind === 'tv' ? 'sonarr' : 'radarr') : QCATS[stream] || 'radiant';
  forgetLists();
  if (magnetUrl?.startsWith('magnet:')) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: magnetUrl, category } }); return { ok: true }; }
  const got = await fetchRelease(downloadUrl || magnetUrl);
  if (got.magnet) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: got.magnet, category } }); return { ok: true }; }
  const buf = got.torrent;
  const fd = new FormData();
  fd.append('torrents', new Blob([buf], { type: 'application/x-bittorrent' }), 'release.torrent');
  fd.append('category', category);
  await qbit('/api/v2/torrents/add', { method: 'POST', form: fd });
  return { ok: true };
}));

// Downloads (qBittorrent)
app.get('/api/downloads', wrap(async () => {
  if (MOCK) return mock.downloads();
  const t = await qbit('/api/v2/torrents/info?sort=added_on&reverse=true');
  return t.map((x) => ({ hash: x.hash, name: x.name, progress: x.progress, state: x.state, size: x.size, dlspeed: x.dlspeed, upspeed: x.upspeed, eta: x.eta, category: x.category, seeds: x.num_seeds, added: x.added_on }));
}));
// Free space where downloads land, and how much is still to come
app.get('/api/disk', wrap(async () => {
  if (MOCK) return mock.disk();
  const [m, t] = await Promise.all([qbit('/api/v2/sync/maindata?rid=0'), qbit('/api/v2/torrents/info')]);
  return { free: m.server_state?.free_space_on_disk ?? null, pending: t.reduce((a, x) => a + (x.amount_left || 0), 0) };
}));
const lib = titles({ call, qbit });
const which = (q) => {
  if (q.hash) { if (!/^[a-f0-9]{40}$/i.test(q.hash)) throw new HttpError(400, 'Bad id.'); return { hash: q.hash }; }
  const tmdbId = Number(q.id);
  if (!['movie', 'tv'].includes(q.type) || !Number.isInteger(tmdbId) || tmdbId <= 0) throw new HttpError(400, 'Bad id.');
  return { type: q.type, tmdbId };
};
// Playing: which files a title or a finished download has, and the files themselves
app.get('/api/files', wrap(async (req) => {
  if (isGuest(req) && req.query.hash) throw new HttpError(403, 'Guests can only watch.');
  const files = MOCK ? mock.files(req.query) : await lib.filesFor(which(req.query));
  return isGuest(req) ? files.filter((f) => guestFile(req, f.file) || MOCK) : files;
}));
app.get('/api/stream', (req, res) => {
  if (!MOCK && !guestFile(req, req.query.file)) return res.status(403).json({ error: 'Guests can only watch what was shared with them.' });
  (MOCK ? mock.stream(req, res) : media.stream(req, res)).catch((e) => res.status(e.status || 500).json({ error: e.message }));
});
app.get('/api/audio/:kind(music|audiobooks)', wrap(async (req) => {
  if (isGuest(req) && !req.user.libraries.includes('music')) throw new HttpError(403, "Music wasn't shared with you.");
  return MOCK ? mock.shelf(req.params.kind) : media.shelf(req.params.kind);
}));
app.get('/api/audio/cover', (req, res) => { media.cover(req, res).catch((e) => res.status(e.status || 500).end()); });

// Deleting: look first, then delete for good
app.get('/api/remove', wrap(async (req) => (MOCK ? mock.plan(req.query) : lib.plan(which(req.query)))));
app.post('/api/remove', wrap(async (req) => { if (MOCK) return mock.remove(req.body || {}); const done = await lib.remove(which(req.body || {})); forgetLists(); return done; }));

// Storage, and the download settings people actually change
app.get('/api/storage', wrap(async () => {
  if (MOCK) return mock.storage();
  const [d, movies, shows, music, books] = await Promise.all([media.drive(), call('radarr', '/api/v3/movie').catch(() => []), call('sonarr', '/api/v3/series').catch(() => []),
    media.sizeOf('torrents/music'), media.sizeOf('torrents/audiobooks')]);
  const sum = (xs, f) => xs.reduce((a, x) => a + (f(x) || 0), 0);
  return { ...d, movies: sum(movies, (m) => m.sizeOnDisk), shows: sum(shows, (s) => s.statistics?.sizeOnDisk), audio: music + books };
}));
const LIMITS = { down: 'dl_limit', up: 'up_limit', active: 'max_active_downloads' };
const limits = async () => {
  const p = await qbit('/api/v2/app/preferences');
  return { down: p.dl_limit, up: p.up_limit, active: p.max_active_downloads, seed: !p.max_ratio_enabled };
};
app.get('/api/limits', wrap(async () => (MOCK ? mock.limits() : limits())));
app.post('/api/limits', wrap(async (req) => {
  if (MOCK) return mock.limits(req.body);
  const b = req.body || {}, set = {};
  for (const [k, name] of Object.entries(LIMITS)) if (k in b) { const n = Number(b[k]); if (!Number.isInteger(n) || n < 0 || n > 1e10) throw new HttpError(400, 'That limit is not valid.'); set[name] = n; }
  if ('active' in b) { set.queueing_enabled = true; set.max_active_torrents = Math.max(5, set.max_active_downloads + 5); }
  if ('seed' in b) { set.max_ratio_enabled = !b.seed; if (!b.seed) { set.max_ratio = 1; set.max_ratio_act = 0; } }
  await qbit('/api/v2/app/setPreferences', { method: 'POST', form: { json: JSON.stringify(set) } });
  return limits();
}));
// "Remux" releases are whole Blu-rays, 30 to 80 GB each. This turns them off in Radarr's and Sonarr's profiles.
const REMUX = /remux/i;
const remux = async () => {
  const ps = (await Promise.all(['radarr', 'sonarr'].map((s) => call(s, '/api/v3/qualityprofile').catch(() => [])))).flat();
  return { allowed: ps.some((p) => p.items.some((i) => i.allowed && REMUX.test(i.quality?.name || i.name))) };
};
// What each profile looked like before Remux was turned off, so turning it on puts it back exactly.
const REMUX_FILE = path.join(process.env.DATA_DIR || '/data', 'remux-before.json');
app.get('/api/remux', wrap(async () => (MOCK ? mock.remux() : remux())));
app.post('/api/remux', wrap(async (req) => {
  if (MOCK) return mock.remux(!!req.body?.allowed);
  const on = !!req.body?.allowed, before = await fs.readFile(REMUX_FILE, 'utf8').then(JSON.parse).catch(() => ({}));
  const nameOf = (i) => i.quality?.name || i.name, idOf = (i) => i.id ?? i.quality?.id, res = (i) => nameOf(i).match(/\d{3,4}p/)?.[0];
  for (const svc of ['radarr', 'sonarr']) for (const p of await call(svc, '/api/v3/qualityprofile')) {
    const key = `${svc}:${p.id}`, was = before[key], mine = p.items.filter((i) => REMUX.test(nameOf(i)));
    if (on) {
      if (mine.some((i) => i.allowed)) continue; // already on, or changed by hand since
      // Without a note of how it was, allow it where Blu-ray of the same size is allowed
      const want = mine.filter((i) => (was ? was.allowed.includes(idOf(i)) : p.items.some((x) => x.allowed && /^bluray-\d+p$/i.test(nameOf(x)) && res(x) === res(i))));
      if (!want.length) continue;
      for (const i of want) i.allowed = true;
      if (was && p.cutoff === was.movedTo) p.cutoff = was.cutoff;
    } else {
      const allowed = mine.filter((i) => i.allowed).map(idOf);
      if (!allowed.length || p.items.filter((i) => i.allowed).length === allowed.length) continue; // a Remux-only profile is a deliberate choice
      const note = { allowed, cutoff: p.cutoff };
      for (const i of mine) i.allowed = false;
      if (!p.items.some((i) => i.allowed && idOf(i) === p.cutoff)) p.cutoff = idOf(p.items.filter((i) => i.allowed).at(-1));
      before[key] = { ...note, movedTo: p.cutoff };
      await fs.writeFile(REMUX_FILE, JSON.stringify(before)); // written first, so it's never lost halfway
    }
    await call(svc, `/api/v3/qualityprofile/${p.id}`, { method: 'PUT', body: p });
  }
  return remux();
}));

app.post('/api/downloads/:hash/:action', wrap(async (req) => {
  const { hash, action } = req.params;
  if (!/^[a-f0-9]{40}$/i.test(hash) && hash !== 'all') throw new HttpError(400, 'Bad id.');
  if (MOCK) return { ok: true };
  const pairs = action === 'pause' ? ['stop', 'pause'] : action === 'resume' ? ['start', 'resume'] : null;
  if (!pairs) throw new HttpError(400, 'Unknown action.');
  if (action === 'resume' && hash !== 'all') {
    const [t] = await qbit(`/api/v2/torrents/info?hashes=${hash}`);
    if (t && !t.completed) await ensureRoom(t.amount_left); // once started, its space is already reserved
  }
  try { await qbit(`/api/v2/torrents/${pairs[0]}`, { method: 'POST', form: { hashes: hash } }); }
  catch (e) { if (e.status === 404) await qbit(`/api/v2/torrents/${pairs[1]}`, { method: 'POST', form: { hashes: hash } }); else throw e; }
  return { ok: true };
}));

// Library (Radarr / Sonarr)
const img = (images, type) => images?.find((i) => i.coverType === type)?.remoteUrl || null;
app.get('/api/library/:kind', wrap(async (req) => {
  const libs = isGuest(req) ? req.user.libraries : null;
  if (libs && req.params.kind === 'movies' && !libs.includes('movies')) throw new HttpError(403, "Movies weren't shared with you.");
  if (libs && req.params.kind === 'tv' && !libs.includes('tv') && !libs.includes('anime')) throw new HttpError(403, "Shows weren't shared with you.");
  if (MOCK) return mock.library(req.params.kind);
  if (req.params.kind === 'tv') {
    let s = await call('sonarr', '/api/v3/series');
    if (libs) s = s.filter((x) => (x.seriesType === 'anime' || /\/anime\//.test(x.path) ? libs.includes('anime') : libs.includes('tv')));
    return s.map((x) => ({ id: x.tmdbId || null, libId: x.id, type: 'tv', title: x.title, year: x.year, overview: x.overview, size: x.statistics?.sizeOnDisk || 0, added: x.added, poster: img(x.images, 'poster'), backdrop: img(x.images, 'fanart'), have: x.statistics?.episodeFileCount ?? 0, total: x.statistics?.episodeCount ?? 0 }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  const m = await call('radarr', '/api/v3/movie');
  return m.map((x) => ({ id: x.tmdbId, libId: x.id, type: 'movie', title: x.title, year: x.year, overview: x.overview, size: x.sizeOnDisk || 0, added: x.movieFile?.dateAdded || x.added, quality: x.movieFile?.quality?.quality?.name || null, runtime: x.runtime || null, poster: img(x.images, 'poster'), backdrop: img(x.images, 'fanart'), have: x.hasFile ? 1 : 0, total: 1 }))
    .sort((a, b) => a.title.localeCompare(b.title));
}));

// ---- Indexers ----
const ix = indexerKit({ call, notify: notes.notify });
const more = extrasKit({ cfg, call, qbit, notify: notes.notify });
app.get('/api/indexers', wrap(async () => (MOCK ? mock.indexers() : ix.list())));
app.post('/api/indexers/find', wrap(async () => (MOCK ? mock.findIndexers() : ix.start())));
app.post('/api/indexers/:id(\\d+)', wrap(async (req) => (MOCK ? { ok: true } : ix.setEnabled(req.params.id, !!req.body?.on))));
// Live progress of the finder, as server-sent events. Earlier events of the run are sent first.
app.get('/api/indexers/progress', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const k = MOCK ? mock : ix;
  const send = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  for (const ev of k.feed()) send(ev);
  send({ type: 'hello', running: k.running() });
  const off = k.subscribe(send), beat = setInterval(() => res.write(': keep-alive\n\n'), 20000);
  req.on('close', () => { off(); clearInterval(beat); });
});

// ---- Music (Lidarr) ----
app.get('/api/music/library', wrap(async () => (MOCK ? mock.musicLibrary() : more.musicLibrary())));
app.get('/api/music/lookup', wrap(async (req) => (MOCK ? mock.musicLookup(req.query.q) : more.musicLookup(req.query.q))));
app.post('/api/music/add', wrap(async (req) => { const v = MOCK ? { ok: true, name: 'Demo' } : await more.musicAdd(req.body || {}); notes.notify({ title: 'Added to Lidarr', message: `${v.name}: Lidarr is looking for it now.`, tags: ['musical_note'], kind: 'request' }); return v; }));

// ---- Subtitles, watch history, cleanups, games, VPN, notifications ----
app.get('/api/subtitles/:type(movie|tv)/:id(\\d+)', wrap(async (req) => (MOCK ? mock.subtitles(req.params.type) : more.subtitles(req.params.type, Number(req.params.id)).catch(() => null))));
app.get('/api/watched', wrap(async () => (MOCK ? mock.watched() : more.watched())));
app.get('/api/watched/art', (req, res) => { if (MOCK) return res.status(404).end(); more.watchedArt(req, res).catch(() => res.status(502).end()); });
app.get('/api/cleanups', wrap(async () => (MOCK ? mock.cleanups() : more.cleanups())));
app.get('/api/games', wrap(async () => (MOCK ? mock.games() : more.games())));
app.post('/api/games/scan', wrap(async (req) => (MOCK ? { ok: true } : more.requestScan(String(req.body?.name || '')))));
app.get('/api/vpn', wrap(async () => (MOCK ? { on: false, container: false, routed: false } : more.vpn())));
app.get('/api/notifications', wrap(async () => ({
  topic: MOCK ? 'http://192.168.1.20:8090/radiant-demo' : notes.topic() ? `http://${env('LAN_IP', 'YOUR-PC')}:8090/${notes.topic()}` : null,
  away: MOCK ? 'https://media-pc.tail1234.ts.net:8090/radiant-demo' : notes.topic() && cfg.tailscale ? `https://${cfg.tailscale}:8090/${notes.topic()}` : null,
  items: MOCK ? mock.notifications() : await notes.recent(),
})));
app.post('/api/notifications/test', wrap(async () => notes.test()));

// ---- VLC: a playlist of short-lived stream links ----
const jelly = jellyfinKit({ log: console.log });
const LINK_HOURS = 6;
const signLink = (file) => { const body = Buffer.from(JSON.stringify({ f: file, exp: Date.now() + LINK_HOURS * 3600e3 })).toString('base64url'); return `${body}.${crypto.createHmac('sha256', cfg.secret).update('play:' + body).digest('base64url')}`; };
const readLink = (t) => {
  const [body, sig] = String(t || '').split('.');
  const want = body && crypto.createHmac('sha256', cfg.secret).update('play:' + body).digest('base64url');
  if (!body || !sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const j = JSON.parse(Buffer.from(body, 'base64url').toString()); return j.exp > Date.now() ? j.f : null; } catch { return null; }
};
const origin = (req, port) => `${req.protocol}://${req.hostname}${port ? `:${port}` : req.get('x-forwarded-port') || (req.socket.localPort && ![80, 443].includes(req.socket.localPort) && !req.get('x-forwarded-proto') ? `:${req.socket.localPort}` : '')}`;
app.post('/api/vlc', wrap(async (req) => {
  const list = (Array.isArray(req.body?.files) ? req.body.files : []).slice(0, 400);
  if (!list.length) throw new HttpError(400, 'Nothing to play.');
  const title = String(req.body?.title || 'Radiant').replace(/[\r\n]+/g, ' ').slice(0, 120);
  if (MOCK) return { title, links: list.map((f, i) => ({ label: f.label || `Part ${i + 1}`, url: `http://192.168.1.20:8096/Videos/demo${i}/stream?static=true&ApiKey=demo-short-lived-token` })), via: 'jellyfin', hours: LINK_HOURS };
  let token = null; const links = [];
  for (const f of list) {
    const rel = String(f.file || '');
    await media.locate(rel);
    if (!guestFile(req, rel)) throw new HttpError(403, 'Guests can only watch what was shared with them.');
    // The owner gets Jellyfin's own stream when Jellyfin has the file; guests (and anything else) a Radiant link for just that file
    const item = !isGuest(req) && jelly.ok() ? await jelly.itemFor(rel).catch(() => null) : null;
    if (item) {
      token ??= await jelly.linkToken();
      const jf = cfg.tailscale && req.hostname === cfg.tailscale ? `https://${cfg.tailscale}:8096` : `${req.protocol === 'https' ? 'https' : 'http'}://${req.hostname}:8096`;
      links.push({ label: f.label || item.Name, url: `${jf}/Videos/${item.Id}/stream?static=true&ApiKey=${token}` });
    } else links.push({ label: f.label || path.basename(rel), url: `${origin(req)}/play/${signLink(rel)}/${encodeURIComponent(path.basename(rel))}` });
  }
  return { title, links, via: token ? 'jellyfin' : 'radiant', hours: LINK_HOURS };
}));
// What a VLC link opens: one file, while its link is valid. No sign-in: the link is the permission.
app.get('/play/:token/:name', (req, res) => {
  const file = readLink(req.params.token);
  if (!file) return res.status(410).send('This link has expired. Make a new one in Radiant.');
  req.query.file = file;
  media.stream(req, res).catch((e) => res.status(e.status || 500).send(e.message));
});

// ---- Share library (Wizarr + guest logins) ----
const shares = shareKit({ users, jellyfin: jelly });
app.get('/api/share/options', wrap(async () => (MOCK ? mock.shareOptions() : shares.options())));
app.post('/api/share', wrap(async (req) => (MOCK ? mock.shareMade(req.body) : shares.create(req.body || {}, req))));
app.get('/api/shares', wrap(async () => (MOCK ? mock.shares() : shares.list())));
app.delete('/api/shares/:id', wrap(async (req) => (MOCK ? { ok: true, plexJellyfin: 1, radiant: 1 } : shares.revoke(req.params.id))));

// ---- Pick episodes from a batch or season pack ----
async function refreshLibraries() {
  await jelly.refresh().catch(() => {});
  if (!cfg.plexToken) return;
  const secs = await fetch(`${cfg.plex.url}/library/sections`, { headers: { 'X-Plex-Token': cfg.plexToken, Accept: 'application/json' } }).then((r) => r.json()).catch(() => null);
  for (const d of secs?.MediaContainer?.Directory || []) if (d.type === 'show') await fetch(`${cfg.plex.url}/library/sections/${d.key}/refresh`, { headers: { 'X-Plex-Token': cfg.plexToken } }).catch(() => {});
}
const picks = pickerKit({ call, qbit, ensureRoom, ensureTracked, notify: notes.notify, refresh: refreshLibraries });
app.get('/api/picker', wrap(async () => (MOCK ? mock.picks() : picks.list())));
app.post('/api/picker', wrap(async (req) => {
  const { downloadUrl, magnetUrl, title, tmdbId, stream, vpnOk } = req.body || {};
  const v = MOCK ? { on: false } : await more.vpn();
  if (!v.on && !vpnOk) throw new HttpError(428, 'The VPN is off. Confirm that you want to download without it.');
  if (MOCK) return { id: 'demo' };
  const got = await fetchRelease(downloadUrl || magnetUrl);
  return picks.start({ ...got, title, tmdbId, stream: stream === 'anime' ? 'anime' : 'tv' });
}));
app.get('/api/picker/:id([a-f0-9]{10}|demo)', wrap(async (req) => (MOCK ? mock.pick() : picks.view(req.params.id))));
app.post('/api/picker/:id([a-f0-9]{10}|demo)/download', wrap(async (req) => (MOCK ? { ...mock.pick(), state: 'downloading', chosen: req.body?.files || [], progress: 0 } : picks.download(req.params.id, req.body?.files))));
app.delete('/api/picker/:id([a-f0-9]{10}|demo)', wrap(async (req) => (MOCK ? { ok: true } : picks.cancel(req.params.id))));

// ---- Game library (RomM), disks (Scrutiny), music filing (Beets) ----
const stk = stackKit({ qbit, call, notify: notes.notify });
app.get('/api/games/library', wrap(async () => (MOCK ? mock.gameLibrary() : stk.gameLibrary())));
app.get('/api/games/cover', (req, res) => { if (MOCK) return res.status(404).end(); stk.gameCover(String(req.query.p || ''), res).catch(() => res.status(502).end()); });
app.get('/api/games/links', wrap(async (req) => ({ romm: shares.base(8095, req), gamevault: shares.base(8085, req) })));
app.get('/api/disks', wrap(async () => (MOCK ? mock.disks() : stk.disks())));
app.get('/api/music/filed', wrap(async () => (MOCK ? mock.filed() : stk.musicStatus())));
app.post('/api/music/refile/:hash', wrap(async (req) => (MOCK ? { ok: true } : stk.refileMusic(req.params.hash))));

// ---- First-run setup ----
const setup = setupKit({ cfg, call, qbit, ix, notify: notes.notify, mock: MOCK });
app.get('/api/setup', wrap(async () => setup.state()));
app.post('/api/setup/:step', wrap(async (req) => setup.run(req.params.step, req.body || {})));
app.get('/api/setup/progress', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const off = setup.subscribe(send), beat = setInterval(() => res.write(': keep-alive\n\n'), 20000);
  req.on('close', () => { off(); clearInterval(beat); });
});

app.get('/healthz', (req, res) => res.send('ok'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Static app
const dist = path.join(__dirname, '..', 'dist');
app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(dist, { maxAge: '1h', index: false }));
app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });

const port = Number(env('PORT', '3000'));
app.listen(port, () => console.log(`Radiant ${updater.VERSION} on :${port}${MOCK ? ' (mock data)' : ''}`));
// The guest address: the same app, but only guests can sign in, and only to watch
if (cfg.guestPort && cfg.guestPort !== port) app.listen(cfg.guestPort, () => console.log(`Guest view on :${cfg.guestPort}`));
if (!MOCK) {
  updater.schedule();
  ix.boot().catch((e) => console.log('indexers:', e.message));
  more.start();
  picks.begin(); stk.begin();
  // Share expiry, VLC link expiry, and watch-only rules for shared Jellyfin accounts
  const upkeep = () => { shares.sweep().catch(() => {}); jelly.sweep().catch(() => {}); jelly.enforce().catch(() => {}); };
  setTimeout(upkeep, 20000); setInterval(upkeep, 10 * 60 * 1000);
  // The nightly indexer check runs once a day after 03:30
  let lastNight = null;
  setInterval(() => {
    const d = new Date(), day = d.toDateString();
    if (d.getHours() * 60 + d.getMinutes() >= 210 && lastNight !== day && !ix.running()) { lastNight = day; ix.nightly().catch((e) => console.log('nightly:', e.message)); }
  }, 10 * 60 * 1000);
}

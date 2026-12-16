// Radiant backend: serves the app and talks to the Media Stack services.
// API keys stay here on the server; the browser never sees them.
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as mock from './mock.js';
import * as updater from './updater.js';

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
];

async function ping(url, okCodes = null) {
  const t = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const ok = okCodes ? okCodes.includes(r.status) : r.status < 500;
    return { up: ok, ms: Date.now() - t };
  } catch { return { up: false, ms: null }; }
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function call(svc, p, { method = 'GET', body, query } = {}) {
  const s = cfg[svc];
  if (!s.key) throw new HttpError(503, `${svc} isn't connected to Radiant yet (no API key).`);
  const u = new URL(s.url + p);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') u.searchParams.set(k, v);
  const r = await fetch(u, {
    method,
    headers: { 'X-Api-Key': s.key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(method === 'GET' && p.includes('search') ? 90000 : 20000),
  }).catch(() => { throw new HttpError(502, `Couldn't reach ${svc}.`); });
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
app.use(express.json());
app.use(cookieParser());

const token = () => crypto.createHmac('sha256', cfg.secret).update('radiant-session-v1').digest('hex');
function authed(req) {
  if (MOCK && !cfg.password) return true;
  const t = req.cookies?.radiant || '';
  const a = Buffer.from(t), b = Buffer.from(token());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.get('/api/session', (req, res) => res.json({ authed: authed(req), configured: !!cfg.password || MOCK }));
const attempts = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.ip; const now = Date.now();
  const a = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (a.length >= 10) return res.status(429).json({ error: 'Too many tries. Wait a few minutes.' });
  const given = Buffer.from(String(req.body?.password || '')), real = Buffer.from(cfg.password);
  if (!cfg.password || given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    a.push(now); attempts.set(ip, a);
    return res.status(401).json({ error: 'That password is not right.' });
  }
  res.cookie('radiant', token(), { httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 30 });
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { res.clearCookie('radiant'); res.json({ ok: true }); });

app.use('/api', (req, res, next) => (authed(req) ? next() : res.status(401).json({ error: 'Sign in first.' })));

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
  if (MOCK) return mock.services(SERVICES);
  const out = await Promise.all(SERVICES.map(async (s) => ({ id: s.id, name: s.name, role: s.role, port: s.port, path: s.path, ...(await s.health()) })));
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
app.get('/api/discover/:type', wrap(async (req) => {
  const type = req.params.type === 'tv' ? 'tv' : 'movies';
  if (MOCK) return Number(req.query.page || 1) > 1 ? [] : mock.discover(type, req.query.genre);
  const d = await call('seerr', `/api/v1/discover/${type}`, { query: { page: req.query.page || 1, genre: req.query.genre, sortBy: 'popularity.desc' } });
  return d.results.map(tmdbItem).filter((x) => x.poster);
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
  };
}));
app.post('/api/request', wrap(async (req) => {
  const { type, id } = req.body || {};
  if (MOCK) return { ok: true };
  const body = { mediaType: type === 'tv' ? 'tv' : 'movie', mediaId: Number(id) };
  if (body.mediaType === 'tv') body.seasons = 'all';
  await call('seerr', '/api/v1/request', { method: 'POST', body });
  return { ok: true };
}));

// Prowlarr's download links carry its API key. Take it out before a link goes to the browser;
// /api/grab puts it back on the server.
function withoutKey(link) {
  try { const u = new URL(link); u.searchParams.delete('apikey'); return u.toString(); } catch { return null; }
}

// Indexer search (Prowlarr)
const CATS = { movies: '2000', tv: '5000', music: '3000', audiobooks: '3030', books: '7000' };
app.get('/api/releases', wrap(async (req) => {
  const cat = CATS[req.query.stream] || '';
  if (MOCK) return mock.releases(req.query.q, req.query.stream);
  const query = new URLSearchParams({ query: String(req.query.q || ''), type: 'search', limit: '100' });
  if (cat) query.append('categories', cat);
  const d = await call('prowlarr', `/api/v1/search?${query}`);
  return d.map((r) => ({
    guid: r.guid, indexerId: r.indexerId, title: r.title, indexer: r.indexer, size: r.size,
    seeders: r.seeders ?? null, leechers: r.leechers ?? null, age: r.age, protocol: r.protocol,
    downloadUrl: r.downloadUrl ? withoutKey(r.downloadUrl) : null, magnetUrl: r.magnetUrl?.startsWith('magnet:') ? r.magnetUrl : r.magnetUrl ? withoutKey(r.magnetUrl) : null,
  })).filter((r) => r.protocol === 'torrent').sort((a, b) => (b.seeders || 0) - (a.seeders || 0)).slice(0, 60);
}));

// Send a release to qBittorrent
const QCATS = { movies: 'radarr', tv: 'sonarr', music: 'music', audiobooks: 'audiobooks', books: 'books' };
app.post('/api/grab', wrap(async (req) => {
  const { downloadUrl, magnetUrl, stream } = req.body || {};
  if (MOCK) return { ok: true };
  const category = QCATS[stream] || 'radiant';
  if (magnetUrl?.startsWith('magnet:')) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: magnetUrl, category } }); return { ok: true }; }
  const link = downloadUrl || magnetUrl;
  if (!link) throw new HttpError(400, 'This release has no download link.');
  // Search results link to Prowlarr's download proxy. Always fetch it from Prowlarr's internal
  // address, whatever host the link names, so this can't be used to fetch anything else.
  const u = new URL(link);
  if (!/\/download\b/.test(u.pathname)) throw new HttpError(400, 'Unexpected download link.');
  u.searchParams.set('apikey', cfg.prowlarr.key);
  const internal = new URL(u.pathname + u.search, cfg.prowlarr.url);
  const r = await fetch(internal, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const loc = r.headers.get('location') || '';
  if (loc.startsWith('magnet:')) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: loc, category } }); return { ok: true }; }
  if (!r.ok) throw new HttpError(502, `The indexer didn't return a torrent (${r.status}).`);
  const buf = Buffer.from(await r.arrayBuffer());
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
  return t.map((x) => ({ hash: x.hash, name: x.name, progress: x.progress, state: x.state, size: x.size, dlspeed: x.dlspeed, upspeed: x.upspeed, eta: x.eta, category: x.category }));
}));
// Free space where downloads land, and how much is still to come
app.get('/api/disk', wrap(async () => {
  if (MOCK) return mock.disk();
  const [m, t] = await Promise.all([qbit('/api/v2/sync/maindata?rid=0'), qbit('/api/v2/torrents/info')]);
  return { free: m.server_state?.free_space_on_disk ?? null, pending: t.reduce((a, x) => a + (x.amount_left || 0), 0) };
}));
app.post('/api/downloads/:hash/:action', wrap(async (req) => {
  const { hash, action } = req.params;
  if (!/^[a-f0-9]{40}$/i.test(hash) && hash !== 'all') throw new HttpError(400, 'Bad id.');
  if (MOCK) return { ok: true };
  const pairs = action === 'pause' ? ['stop', 'pause'] : action === 'resume' ? ['start', 'resume'] : null;
  if (!pairs) throw new HttpError(400, 'Unknown action.');
  try { await qbit(`/api/v2/torrents/${pairs[0]}`, { method: 'POST', form: { hashes: hash } }); }
  catch (e) { if (e.status === 404) await qbit(`/api/v2/torrents/${pairs[1]}`, { method: 'POST', form: { hashes: hash } }); else throw e; }
  return { ok: true };
}));

// Library (Radarr / Sonarr)
const img = (images, type) => images?.find((i) => i.coverType === type)?.remoteUrl || null;
app.get('/api/library/:kind', wrap(async (req) => {
  if (MOCK) return mock.library(req.params.kind);
  if (req.params.kind === 'tv') {
    const s = await call('sonarr', '/api/v3/series');
    return s.map((x) => ({ id: x.id, title: x.title, year: x.year, poster: img(x.images, 'poster'), have: x.statistics?.episodeFileCount ?? 0, total: x.statistics?.episodeCount ?? 0 }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  const m = await call('radarr', '/api/v3/movie');
  return m.map((x) => ({ id: x.id, title: x.title, year: x.year, poster: img(x.images, 'poster'), have: x.hasFile ? 1 : 0, total: 1 }))
    .sort((a, b) => a.title.localeCompare(b.title));
}));

app.get('/healthz', (req, res) => res.send('ok'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Static app
const dist = path.join(__dirname, '..', 'dist');
app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(dist, { maxAge: '1h', index: false }));
app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });

const port = Number(env('PORT', '3000'));
app.listen(port, () => console.log(`Radiant ${updater.VERSION} on :${port}${MOCK ? ' (mock data)' : ''}`));
if (!MOCK) updater.schedule();

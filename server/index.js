// Radiant backend: serves the app and talks to the stack's services (Radarr, Sonarr, Jellyfin, Plex and the rest).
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
import * as books from './books.js';
import * as recs from './recs.js';
import drop from './drop.js';
import * as eps from './episodes.js';
import * as best from './bestpick.js';
import torboxKit from './torbox.js';
import * as watch from './watch.js';
import * as people from './people.js';
import { lyrics as lyricsOf } from './lyrics.js';
import titles from './titles.js';
import indexerKit, { CATEGORIES as IX_CATS } from './indexers.js';
import extrasKit, { trust } from './extras.js';
import * as notes from './notify.js';
import authKit, { guestMay, FOLDERS, LIBRARIES } from './auth.js';
import shareKit from './share.js';
import tvKit from './tv.js';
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
  { id: 'kavita', name: 'Kavita', role: 'Manga, manhwa and books', port: 5000, path: '/', health: () => ping(env('KAVITA_URL', 'http://kavita:5000') + '/api/health') },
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
  u.search = u.search.replace(/\+/g, '%20'); // spaces as %20: Seerr refuses '+' in a search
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
app.use(compression({ filter: (req, res) => !req.path.startsWith('/api/stream') && !req.path.startsWith('/hls/') && !req.path.startsWith('/play/') && !req.path.startsWith('/api/download') && !req.path.endsWith('/progress') && compression.filter(req, res) }));
app.use(express.json());
app.use(cookieParser());

const users = authKit({ secret: cfg.secret, password: cfg.password, adminName: cfg.adminName, mock: MOCK });
const tv = tvKit({ secret: cfg.secret, issueFor: users.issueFor });
// Behind Tailscale Serve and Docker, the address and https come from the proxy
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
const onGuestPort = (req) => req.socket.localPort === cfg.guestPort;
// Visitors from the internet (through Funnel) to the guest view: only the countries the owner picked. Home, Tailscale
// and LAN visitors aren't checked. A failed lookup lets the visitor through rather than locking family out.
const geoMemo = new Map();
const publicIp = (ip) => {
  const a = String(ip || '').replace(/^::ffff:/, '').toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) return /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(a) ? null : a;
  // IPv6 (common on Indian mobile networks): skip loopback, link-local, private and Tailscale's own range
  if (a.includes(':')) return /^(::1?$|fe[89ab]|f[cd]|fd7a:115c:a1e0)/.test(a) ? null : a;
  return null;
};
async function countryOf(ip) {
  const m = geoMemo.get(ip);
  if (m && Date.now() - m.at < 24 * 3600e3) return m.cc;
  const cc = await fetch(`https://ipwho.is/${ip}?fields=success,country_code`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).then((d) => (d.success ? d.country_code : null)).catch(() => null);
  geoMemo.set(ip, { at: Date.now(), cc }); if (geoMemo.size > 5000) geoMemo.clear();
  return cc;
}
app.use(async (req, res, next) => {
  if (MOCK || !onGuestPort(req) || req.path === '/healthz' || req.path === '/version') return next();
  const ip = publicIp(req.ip);
  if (!ip || !remote.countries?.length) return next();
  const cc = await countryOf(ip);
  if (!cc || remote.countries.includes(cc)) return next();
  res.status(403).type('text').send('Radiant is not available here.');
});
const cookie = (res, user) => res.cookie('radiant', users.issue(user), { httpOnly: true, sameSite: 'lax', secure: res.req.secure, maxAge: 1000 * 60 * 60 * 24 * 30 });

app.get('/api/session', async (req, res) => {
  const u = await users.who(req);
  const guestDoor = onGuestPort(req);
  res.json({ authed: !!u && (!guestDoor || u.role === 'guest'), role: u?.role || null, name: u?.name || null, libraries: u?.libraries || null, expires: u?.expires || null, downloads: u ? await canDownload(u) : false, torbox: u ? await tbAllowed(u) : false, configured: !!cfg.password || MOCK, guestDoor, setup: MOCK ? null : await setup.pending().catch(() => null) });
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

// ---- The TV app: a TV signs in with a code someone types on their phone (see tv.js) ----
const tvTries = new Map();
app.post('/api/tv/start', (req, res) => {
  const now = Date.now(), a = (tvTries.get(req.ip) || []).filter((t) => now - t < 10 * 60e3);
  if (a.length >= 30) return res.status(429).json({ error: 'Too many codes. Wait a few minutes.' });
  a.push(now); tvTries.set(req.ip, a);
  try { const c = tv.start(); if (MOCK) console.log(`TV code ${c.code}`); res.json(c); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
app.get('/api/tv/poll', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(tv.poll(req.query.code, req.query.key)); });
// The app itself, for the Roku's install page (a signed link that works for an hour without a sign-in)
app.get('/tv/app/:token', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const d = tv.readLink(String(req.params.token).replace(/\.zip$/, ''));
  if (!d) return res.status(410).type('text').send('This download link has expired. Get a new one in Radiant → TV.');
  try {
    const z = await tv.appZip({ server: d.s, name: d.n, version: updater.VERSION });
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="Radiant-TV.zip"', 'Cache-Control': 'no-store' }).send(z);
  } catch (e) { res.status(500).type('text').send(e.message); }
});

// ---- Requests from friends: one-tap Approve / Decline from the ntfy alert ----
// The buttons call this link from your phone. It carries a signature, so it works without signing in, for that request only.
const askSig = (id, ok) => crypto.createHmac('sha256', cfg.secret).update(`ask:${id}:${ok ? 1 : 0}`).digest('base64url').slice(0, 32);
let ownerOrigin = null; // where you last opened Radiant from; the alert's buttons point there
const answerBase = () => ownerOrigin || (cfg.tailscale ? `https://${cfg.tailscale}` : env('LAN_IP') ? `http://${env('LAN_IP')}:${env('PORT', '3000')}` : null);
async function answerAsk(id, ok) {
  const r = await people.decide(id, ok);
  if (ok && !r.already && !MOCK) {
    const body = { mediaType: r.item.type, mediaId: r.item.tmdbId };
    if (body.mediaType === 'tv') body.seasons = 'all';
    await call('seerr', '/api/v1/request', { method: 'POST', body }).catch((e) => { console.log('ask approve:', e.message); });
    forgetLists();
  }
  return r;
}
app.all('/api/asks/:id([a-f0-9]{10})/answer', async (req, res) => {
  const ok = req.query.ok === '1', sig = String(req.query.sig || '');
  const want = askSig(req.params.id, ok);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return res.status(403).send('This link is not valid.');
  try {
    const r = await answerAsk(req.params.id, ok);
    res.type('text/plain').send(r.already ? `Already ${r.item.status}: ${r.item.title}` : `${ok ? 'Approved' : 'Declined'}: ${r.item.title}`);
  } catch (e) { res.status(e.status || 500).type('text/plain').send(e.message); }
});

// Every other API route: signed in, and guests only where GUEST_ROUTES allows. Checked here, on the server.
app.use('/api', async (req, res, next) => {
  const u = await users.who(req);
  if (!u) return res.status(401).json({ error: 'Sign in first.' });
  req.user = u;
  if ((u.role !== 'admin' || onGuestPort(req)) && !guestMay(req.method, req.originalUrl.split('?')[0])) return res.status(403).json({ error: 'Guests can only watch. Ask the owner if you need more.' });
  if (onGuestPort(req) && u.role !== 'guest') return res.status(403).json({ error: 'This address is for guests.' });
  if (u.role === 'admin') {
    const proto = String(req.get('x-forwarded-proto') || req.protocol).split(',')[0], host = req.get('host');
    // Remember the owner's address, preferring the Tailscale one (it works from anywhere)
    if (host && ((cfg.tailscale && host.startsWith(cfg.tailscale)) || !ownerOrigin || !(cfg.tailscale && ownerOrigin.includes(cfg.tailscale)))) ownerOrigin = `${cfg.tailscale && host.startsWith(cfg.tailscale) ? 'https' : proto}://${host}`;
  }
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
// Saving a file to your own device: always for you, for a guest only if their share allows it
// TorBox for a guest: their share must allow it (owner: whenever a key is set)
const tbAllowed = async (u) => {
  if (!u) return false;
  if (u.role !== 'guest') return MOCK || !!(await tbx.key());
  if (MOCK) return true;
  return !!(await tbx.key()) && (await shares.torboxFor(u.share).catch(() => ({ on: false }))).on;
};
const canDownload = async (u) => (u?.role !== 'guest' ? !!u : MOCK ? true : shares.allowsDownloads(u.share).catch(() => false));

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).then((d) => res.json(d)).catch((e) => {
  res.status(e.status || 500).json({ error: e.message || 'Something went wrong.' });
});

app.post('/api/tv/approve', wrap(async (req) => tv.approve(req.body?.code, req.user)));
// Where the TV app should find this Radiant: guests get the public link; the owner gets the home (LAN) address
app.get('/api/tv/app', wrap(async (req) => {
  const here = origin(req), local = /\/\/(localhost|127\.|\[::1\])/.test(here);
  const lan = env('LAN_IP') ? `http://${env('LAN_IP')}:${env('PORT', '3000')}` : null;
  let server;
  if (isGuest(req)) server = remote.publicUrl || here;
  else server = /^https?:\/\/[\w.-]+(:\d+)?$/.test(String(req.query.server || '')) ? String(req.query.server) : lan || (local ? null : here);
  return {
    server, lan, guest: isGuest(req),
    url: server ? `/tv/app/${tv.appLink(server, req.user.name)}.zip` : null,
  };
}));

// ---- Each person's own Radiant: progress, continue watching, history ----
const userKey = (req) => (req.user.role === 'admin' ? 'owner' : req.user.id);
app.get('/api/progress', wrap(async (req) => people.placeOf(userKey(req), String(req.query.file || ''))));
app.post('/api/progress', wrap(async (req) => {
  if (req.user.role === 'guest' && !MOCK && !guestFile(req, req.body?.file)) throw new HttpError(403, 'Not one of your files.');
  const b = req.body || {}, out = await people.progress(userKey(req), b);
  // Halfway through an episode: make sure the next ones are coming
  const se = /\bS(\d{1,2})[ ._-]?E(\d{1,4})\b/i.exec(`${b.label || ''} ${path.basename(String(b.file || ''))}`);
  if (b.type === 'tv' && Number(b.id) && se && b.dur > 0 && b.at / b.dur >= 0.5) autoNext(Number(b.id), Number(se[1]), Number(se[2])).catch((e) => console.log('auto next:', e.message));
  return out;
}));

// ---- Next episodes, fetched while you watch ----
// Sonarr monitors and searches the next aired episodes that aren't on the PC yet (with your quality settings).
const AUTO_FILE = path.join(env('DATA_DIR', '/data'), 'autonext.json');
let autoCfg = null;
const autoLoad = async () => (autoCfg ??= await fs.readFile(AUTO_FILE, 'utf8').then(JSON.parse).catch(() => ({ on: true, ahead: 2 })));
const autoAsked = new Map(); // "tmdb:s:e" -> when; each episode asks once a day at most
async function autoNext(tmdbId, season, episode) {
  const c = await autoLoad();
  if (!c.on || MOCK) return;
  const k = `${tmdbId}:${season}:${episode}`;
  if (Date.now() - (autoAsked.get(k) || 0) < 24 * 3600e3) return;
  autoAsked.set(k, Date.now());
  const all = await call('sonarr', '/api/v3/series');
  let ser = all.find((x) => x.tmdbId === tmdbId);
  if (!ser) { const tvdbId = (await call('seerr', `/api/v1/tv/${tmdbId}`).catch(() => null))?.externalIds?.tvdbId; ser = tvdbId && all.find((x) => x.tvdbId === tvdbId); }
  if (!ser) return;
  const list = (await call('sonarr', '/api/v3/episode', { query: { seriesId: ser.id } })).filter((e) => e.seasonNumber > 0).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
  const at = list.findIndex((e) => e.seasonNumber === season && e.episodeNumber === episode);
  if (at < 0) return;
  const want = list.slice(at + 1, at + 1 + (c.ahead || 2)).filter((e) => !e.hasFile && e.airDateUtc && new Date(e.airDateUtc) < Date.now());
  if (!want.length) return;
  const free = (await qbit('/api/v2/sync/maindata?rid=0').catch(() => null))?.server_state?.free_space_on_disk;
  const tag = want.map((e) => `S${String(e.seasonNumber).padStart(2, '0')}E${String(e.episodeNumber).padStart(2, '0')}`).join(', ');
  if (free != null && free < 10 * 1024 ** 3) {
    await notes.notify({ title: '⏭️ Next episodes not fetched', message: `${ser.title} ${tag}: under 10 GB free on the download drive.`, tags: ['warning'], kind: 'disk' }).catch(() => {});
    return;
  }
  await call('sonarr', '/api/v3/episode/monitor', { method: 'PUT', body: { episodeIds: want.map((e) => e.id), monitored: true } });
  await call('sonarr', '/api/v3/command', { method: 'POST', body: { name: 'EpisodeSearch', episodeIds: want.map((e) => e.id) } });
  await notes.notify({ title: '⏭️ Getting the next episodes', message: `${ser.title}: ${tag}`, tags: ['fast_forward'], kind: 'download' }).catch(() => {});
}
app.get('/api/bestpick', wrap(async (req) => best.prefs(String(req.query.stream || 'movies'))));
app.delete('/api/bestpick', wrap(async () => { await best.forget(); return { ok: true }; }));
app.get('/api/autonext', wrap(async () => autoLoad()));
app.post('/api/autonext', wrap(async (req) => {
  const c = await autoLoad();
  if (typeof req.body?.on === 'boolean') c.on = req.body.on;
  if ([1, 2, 3, 5].includes(Number(req.body?.ahead))) c.ahead = Number(req.body.ahead);
  await fs.mkdir(path.dirname(AUTO_FILE), { recursive: true }); await fs.writeFile(AUTO_FILE, JSON.stringify(c));
  return c;
}));
app.get('/api/profile', wrap(async (req) => ({ ...(await people.profile(userKey(req))), asks: await people.asks(userKey(req)) })));
app.post('/api/profile/forget', wrap(async (req) => people.forgetItem(userKey(req), String(req.body?.file || ''))));

// ---- Asking for a title ----
app.get('/api/asks/search', wrap(async (req) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (q.length < 2) return [];
  if (MOCK) return mock.discover('movies').filter((x) => x.title.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
  const d = await call('seerr', '/api/v1/search', { query: { query: q, page: 1 } });
  return d.results.filter((r) => r.mediaType === 'movie' || r.mediaType === 'tv').map(tmdbItem).slice(0, 18)
    .map((x) => ({ id: x.id, type: x.type, title: x.title, year: x.year, poster: x.poster, overview: x.overview, status: x.status }));
}));
app.get('/api/asks', wrap(async (req) => (req.user.role === 'admin' ? people.asks() : people.asks(userKey(req)))));
app.post('/api/asks', wrap(async (req) => {
  const r = await people.ask(userKey(req), req.user.name, req.body || {});
  if (r.fresh && req.user.role === 'guest') {
    const base = answerBase(), id = r.item.id;
    const link = (ok) => `${base}/api/asks/${id}/answer?ok=${ok ? 1 : 0}&sig=${askSig(id, ok)}`;
    await notes.notify({
      title: `🙋 ${req.user.name} asked for ${r.item.title}${r.item.year ? ` (${r.item.year})` : ''}`,
      message: `${r.item.type === 'tv' ? 'Show' : 'Movie'} request. Approve sends it to Seerr to download.`, tags: ['raising_hand'], kind: 'request',
      actions: base ? [{ action: 'http', label: 'Approve', url: link(true), method: 'POST', clear: true }, { action: 'http', label: 'Decline', url: link(false), method: 'POST', clear: true }] : undefined,
    }).catch(() => {});
  }
  return r.item;
}));
app.delete('/api/asks/:id([a-f0-9]{10})', wrap(async (req) => people.cancel(userKey(req), req.params.id)));
app.post('/api/asks/:id([a-f0-9]{10})/decide', wrap(async (req) => (await answerAsk(req.params.id, !!req.body?.ok)).item));
// The owner's view of each friend: what they're watching, how much, and open requests
app.get('/api/friends', wrap(async () => {
  const gs = MOCK ? [{ id: 'g_demo1', name: 'Sam', share: 'demo' }] : (await users.guests()).filter((g) => g.name);
  const info = await people.friends(gs.map((g) => g.id));
  return gs.map((g) => ({ id: g.id, name: g.name, share: g.share, ...info[g.id] }));
}));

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
  date: r.releaseDate || r.firstAirDate || null, genres: r.genreIds || [],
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
// A release's torrent ID (info hash), from Prowlarr or its magnet link: lets TorBox say whether it's cached
function infoHash(r) {
  const h = String(r.infoHash || /xt=urn:btih:([a-z0-9]{32,40})/i.exec(r.magnetUrl || '')?.[1] || '').toLowerCase();
  return /^[a-f0-9]{40}$/.test(h) ? h : null;
}
function withoutKey(link) {
  try { const u = new URL(link); u.searchParams.delete('apikey'); return u.toString(); } catch { return null; }
}

// Indexer search (Prowlarr). Each stream searches its own categories, and only the indexers that carry them.
const CATS = { movies: ['2000'], tv: ['5000'], anime: ['5070'], music: ['3000'], audiobooks: ['3030'], books: ['7000'], games: ['4050', '1000'] };
const IX_FOR = { movies: 'movies', music: 'music', anime: 'anime', games: 'games' };
// Book searches for manga and manhwa also look in comics (7030), which is where Nyaa and the like file them
const BOOKISH = /\b(manga|manhwa|manhua|webtoon|light novel|comic|vol(ume)?\.?\s*\d)/i;
// One Prowlarr search, tidied for the browser
async function searchOnce(q, stream, subKey, onlyIds) {
  const sub = { pc: ['4050'], console: ['1000'] }[stream === 'games' && subKey], cats = sub || CATS[stream] || [];
  const query = new URLSearchParams({ query: String(q || ''), type: 'search', limit: '100' });
  for (const c of cats) query.append('categories', c);
  if (stream === 'books' && BOOKISH.test(String(q || ''))) query.append('categories', '7030');
  if (onlyIds) for (const id of onlyIds) query.append('indexerIds', String(id));
  else if (IX_FOR[stream]) { const ids = await ix.forCategory(IX_FOR[stream]).catch(() => []); for (const id of ids) query.append('indexerIds', String(id)); }
  const d = await call('prowlarr', `/api/v1/search?${query}`);
  return d.map((r) => ({
    guid: r.guid, indexerId: r.indexerId, title: r.title, indexer: r.indexer, size: r.size, hash: infoHash(r),
    seeders: r.seeders ?? null, leechers: r.leechers ?? null, age: r.age, protocol: r.protocol, info: seenInfo(r.infoUrl, r.indexer),
    downloadUrl: r.downloadUrl ? withoutKey(r.downloadUrl) : null, magnetUrl: r.magnetUrl?.startsWith('magnet:') ? r.magnetUrl : r.magnetUrl ? withoutKey(r.magnetUrl) : null,
  })).filter((r) => r.protocol === 'torrent');
}

// TorBox search, made fast: every indexer is asked at once and each answer is checked against TorBox's cache as it
// arrives, so the list can show as soon as enough instant copies are in, without waiting for the slowest indexer.
// The search keeps running in the background and its full answer is remembered for 30 minutes (opening a title warms it).
const tbRuns = new Map(); // key -> run
function tbRun(key, qs, stream) {
  const old = tbRuns.get(key);
  if (old && Date.now() - old.at < (old.done ? 30 * 60e3 : 2 * 60e3)) return old;
  const run = { at: Date.now(), found: new Map(), hot: new Set(), done: false, pending: 0 };
  tbRuns.set(key, run);
  if (tbRuns.size > 300) for (const [k, v] of tbRuns) if (Date.now() - v.at > 30 * 60e3) tbRuns.delete(k);
  (async () => {
    let ids = IX_FOR[stream] ? await ix.forCategory(IX_FOR[stream]).catch(() => []) : [];
    if (!ids.length) ids = (await call('prowlarr', '/api/v1/indexer').catch(() => [])).filter((i) => i.enable && i.protocol === 'torrent').map((i) => i.id);
    const pairs = qs.flatMap((q) => (ids.length ? ids.map((id) => [q, [id]]) : [[q, null]]));
    run.pending = pairs.length;
    await Promise.allSettled(pairs.map(async ([q, only]) => {
      try {
        const xs = await searchOnce(q, stream, null, only);
        const fresh = [];
        for (const r of xs) if (r.hash && !run.found.has(r.hash)) { run.found.set(r.hash, r); fresh.push(r.hash); }
        if (fresh.length) for (const h of await tbx.cached(fresh).catch(() => [])) run.hot.add(h);
      } finally { run.pending--; }
    }));
    run.done = true;
  })().catch(() => { run.done = true; });
  return run;
}
// Wait only as long as it's worth it: plenty found quickly, or a few a little later
async function tbWait(run) {
  for (;;) {
    const t = Date.now() - run.at, n = run.hot.size;
    // Never give up with nothing while indexers are still answering (some take 10+ s); the app asks again for the rest
    if (run.done || t > 25000 || (n >= 8 && t > 1500) || (n >= 3 && t > 3500) || (n >= 1 && t > 5000)) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}

// A show's seasons and names, for placing releases: TMDB (through Seerr), and AniList's names for anime
const showMemo = new Map();
async function showInfo(tmdbId, anime) {
  const had = showMemo.get(tmdbId);
  if (had && Date.now() - had.at < 12 * 3600e3) return had.value;
  const d = await call('seerr', `/api/v1/tv/${tmdbId}`);
  const seasons = (d.seasons || []).map((x) => ({ n: x.seasonNumber, name: x.name, episodes: x.episodeCount || 0 })).sort((a, b) => a.n - b.n);
  const names = [d.name, d.originalName].filter(Boolean);
  if (anime) {
    const m = await fetch('https://graphql.anilist.co', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ query: 'query($s:String){Media(search:$s,type:ANIME,sort:POPULARITY_DESC){title{english romaji} synonyms}}', variables: { s: d.name } }),
    }).then((r) => r.json()).then((j) => j.data?.Media).catch(() => null);
    if (m) names.push(...[m.title.english, m.title.romaji, ...(m.synonyms || [])].filter((x) => x && /^[\x00-\x7f\u00c0-\u017f×’]+$/.test(x)));
  }
  const value = { name: d.name, names: [...new Set(names)], seasons };
  showMemo.set(tmdbId, { at: Date.now(), value });
  return value;
}

app.get('/api/releases', wrap(async (req) => {
  if (req.user?.role === 'guest') { if (req.query.source !== 'torbox') throw new HttpError(403, 'Only the owner can search the indexers.'); await tbGuard(req); }
  const stream = String(req.query.stream || '');
  const placed = req.query.place === '1' && ['tv', 'anime'].includes(stream) && /^\d+$/.test(String(req.query.tmdbId || ''));
  // TorBox list: only releases TorBox already has cached (instant play, full-speed save), from a quick indexer search
  if (req.query.source === 'torbox') {
    const tmdbId = /^\d+$/.test(String(req.query.tmdbId || '')) ? Number(req.query.tmdbId) : null;
    let xs, more = false;
    if (MOCK) xs = mock.releases(req.query.q, stream, placed && req.query).filter((_, i) => i % 2 === 0).map((r) => ({ ...r, cached: true, hash: crypto.createHash('sha1').update(r.guid || r.title).digest('hex') }));
    else {
      if (!(await tbx.key())) throw new HttpError(409, 'TorBox is not set up. Add your API key in Settings → TorBox.');
      const info = placed ? await showInfo(tmdbId, stream === 'anime') : null;
      const name = info?.name || String(req.query.q || ''), pad = (n) => String(n).padStart(2, '0');
      const season = /^\d+$/.test(req.query.season || '') ? Number(req.query.season) : null, episode = season && /^\d+$/.test(req.query.episode || '') ? Number(req.query.episode) : null;
      const qs = [name];
      if (placed && season) qs.push(episode ? `${name} S${pad(season)}E${pad(episode)}` : `${name} S${pad(season)}`);
      const run = tbRun(`${stream}:${qs.join('|')}`, qs, stream);
      if (req.query.warm === '1') return { warming: true };
      await tbWait(run);
      more = !run.done;
      xs = [...run.found.values()].filter((r) => run.hot.has(r.hash)).map((r) => ({ ...r, cached: true }));
      if (placed) return { ...(await withPlaces(xs.filter((r) => !isBook(r.title)).map((r) => ({ ...r, pack: isPack(r.title) })), info, req.query, stream)), more };
    }
    if (stream === 'anime' || stream === 'tv') xs = xs.filter((r) => !isBook(r.title)).map((r) => ({ ...r, pack: isPack(r.title) }));
    if (!placed) return { items: await best.rank(xs.sort((a, b) => (b.seeders || 0) - (a.seeders || 0)).slice(0, 100), stream), more };
    return { ...(await withPlaces(xs, mock.showInfo(), req.query, stream)), more };
  }
  if (MOCK) {
    const xs = mock.releases(req.query.q, stream, placed && req.query).map((r) => ({ ...r, hash: r.hash || crypto.createHash('sha1').update(r.guid || r.title).digest('hex') })).map((r, i) => (stream === 'games' ? { ...r, ...trust(r) } : stream === 'anime' || stream === 'tv' ? { ...r, title: !placed && i % 3 === 0 ? `${r.title.replace(/-GRP\d+$/, '')}.S01-S02.Batch-GRP${i}` : r.title, pack: i % 3 === 0 } : r));
    if (!placed) return best.rank(xs, stream);
    const info = mock.showInfo();
    return withPlaces(xs, info, req.query, stream);
  }
  if (!placed) {
    let out = await searchOnce(req.query.q, stream, req.query.sub);
    if (stream === 'anime' || stream === 'tv') out = out.filter((r) => !isBook(r.title)).map((r) => ({ ...r, pack: isPack(r.title) }));
    if (stream === 'games') out = out.map((r) => ({ ...r, ...trust(r) })).sort((a, b) => (a.trust === 'low') - (b.trust === 'low') || (b.trust === 'known') - (a.trust === 'known') || (b.seeders || 0) - (a.seeders || 0));
    else out.sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
    out = await best.rank(out.slice(0, 60), stream);
    setTimeout(() => { for (const r of out.slice(0, 15)) if (r.info && !picCache.has(r.info) && !quiet(infoSeen.get(r.info))) lookPictures(r.info); }, 0);
    return out;
  }
  // A show: search a few ways at once for what was picked, then place every result against TMDB's seasons
  const info = await showInfo(Number(req.query.tmdbId), stream === 'anime');
  const name = info.name, season = /^\d+$/.test(req.query.season || '') ? Number(req.query.season) : null, episode = /^\d+$/.test(req.query.episode || '') ? Number(req.query.episode) : null;
  const pad = (n) => String(n).padStart(2, '0'), arc = info.seasons.find((x) => x.n === season)?.name;
  const qs = [name];
  if (season) {
    qs.push(episode ? `${name} S${pad(season)}E${pad(episode)}` : `${name} S${pad(season)}`);
    if (arc && !/^(season|series) \d+$/i.test(arc) && arc.toLowerCase() !== name.toLowerCase()) qs.push(`${name} ${arc.replace(/^S\d+\s*•\s*/, '')}`);
    if (episode && stream === 'anime') { const before = info.seasons.filter((x) => x.n > 0 && x.n < season).reduce((a, x) => a + x.episodes, 0); qs.push(`${name} ${pad(before + episode)}`); }
  }
  if (req.query.audio === 'dub') qs.push(`${name} dub`, `${name} dual audio`);
  const found = (await Promise.allSettled([...new Set(qs)].map((q) => searchOnce(q, stream)))).flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  if (!found.length) { const first = await searchOnce(name, stream); found.push(...first); }
  const byGuid = new Map(); for (const r of found) if (!byGuid.has(r.guid) && !isBook(r.title)) byGuid.set(r.guid, { ...r, pack: isPack(r.title) });
  const out = await withPlaces([...byGuid.values()], info, req.query, stream);
  setTimeout(() => { for (const r of out.items.slice(0, 15)) if (r.info && !picCache.has(r.info) && !quiet(infoSeen.get(r.info))) lookPictures(r.info); }, 0);
  return out;
}));
// Place releases against a show's seasons, and say which fit what was picked
async function withPlaces(xs, info, q, stream) {
  const season = q.season === 'other' ? 'other' : /^\d+$/.test(q.season || '') ? Number(q.season) : null, episode = /^\d+$/.test(q.episode || '') ? Number(q.episode) : null;
  const pl = eps.placeAll(xs.map((r) => r.title), info.seasons, info.names);
  const items = xs.map((r, i) => {
    const p = pl[i];
    return { ...r, place: { kind: p.kind, season: p.tmdbSeason ?? null, seasonTo: p.tmdbSeasonTo ?? null, episode: p.tmdbEpisode ?? null, episodeTo: p.tmdbEpisodeTo ?? null, label: eps.label(p, info.seasons), sure: p.sure !== false, group: p.group || null }, fits: eps.fits(p, { season, episode }) };
  }).sort((a, b) => (b.seeders || 0) - (a.seeders || 0)).slice(0, 250);
  return { items: await best.rank(items, stream, { seasons: info.seasons }), show: { name: info.name, seasons: info.seasons } };
}

// ---- Pictures from a release's page on its indexer ----
// Only pages that came back in a search are opened, and only pictures found on those pages are passed on,
// so these two routes can't be used to fetch anything else.
const infoSeen = new Map(), picSeen = new Map(), picCache = new Map();
const remember = (m, k, max = 3000, v = Date.now()) => { m.delete(k); m.set(k, v); if (m.size > max) m.delete(m.keys().next().value); };
function seenInfo(u, indexer) {
  try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return null; remember(infoSeen, x.href, 3000, String(indexer || x.hostname)); return x.href; } catch { return null; }
}
// At most a few pages open at once, and one at a time through FlareSolverr (it runs a whole browser)
const limiter = (n) => { let on = 0; const q = []; const next = () => { if (on >= n || !q.length) return; on++; const [f, ok, no] = q.shift(); f().then(ok, no).finally(() => { on--; next(); }); }; return (f) => new Promise((ok, no) => { q.push([f, ok, no]); next(); }); };
const pageSlot = limiter(3), flareSlot = limiter(1);
// Indexers whose pages never have pictures are left alone for a day
const ixPics = new Map(); // indexer -> { checked, found, since }
const PICS_TTL = 6 * 3600e3, QUIET_AFTER = 6, QUIET_FOR = 24 * 3600e3;
function learn(indexer, n) {
  const k = ixPics.get(indexer) || { checked: 0, found: 0, since: Date.now() };
  if (Date.now() - k.since > QUIET_FOR) Object.assign(k, { checked: 0, found: 0, since: Date.now() });
  k.checked++; if (n) k.found++; ixPics.set(indexer, k);
}
const quiet = (indexer) => { const k = ixPics.get(indexer); return !!k && k.found === 0 && k.checked >= QUIET_AFTER && Date.now() - k.since < QUIET_FOR; };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const NOT_A_SHOT = /logo|icon|avatar|sprite|banner|button|smil|emoji|emoticon|flag|rating|captcha|badge|pixel|spacer|loading|placeholder|favicon|\/ads?\/|userpic|blank\./i;
const IMG = /\.(jpe?g|png|webp)(\?[^\s"'<>]*)?$/i;
// imgbox, pixhost and similar hosts link small thumbnails to the full picture
const fullSize = (u) => u.replace(/\/\/thumbs(\d*)\.imgbox\.com\/(.+)_t\.(\w+)$/i, '//images$1.imgbox.com/$2_o.$3').replace(/\/\/t(\d+)\.pixhost\.to\/thumbs\//i, '//img$1.pixhost.to/images/');
// Screenshots are posted to image hosts or written into the description. A site's own pictures are its
// adverts, logos and buttons, so those only count when they sit inside the description itself.
const AD = /\b(ads?|advert\w*|sponsor\w*|promo\w*|vpn|banner|affiliate|partner)\b/i;
const DESCRIPTION = /<(div|section|td|pre|article)\b[^>]*\b(?:id|class)\s*=\s*["'][^"']*\b(description|descr|torrent-?description|torrent-?detail|torrentinfo|nfo|post-?body|torrent-?body|tab-?content|comment-?body)\b[^"']*["'][^>]*>/i;
function picturesIn(html, base) {
  const own = new URL(base).hostname.replace(/^www\./, '');
  html = html.replace(/<(script|style|noscript|header|nav|footer|aside|iframe)\b[\s\S]*?<\/\1>/gi, ' ');
  const at = html.search(DESCRIPTION), part = at >= 0 ? html.slice(at, at + 400000) : html;
  const found = [];
  const add = (raw, tag = '', inDescription = false) => {
    if (!raw) return;
    let u; try { u = new URL(raw.trim().replace(/&amp;/g, '&'), base); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || !IMG.test(u.pathname) || NOT_A_SHOT.test(u.href) || AD.test(u.href) || AD.test(tag)) return;
    const host = u.hostname.replace(/^www\./, '');
    if ((host === own || host.endsWith('.' + own)) && !inDescription) return; // the site's own furniture
    const href = fullSize(u.href); if (!found.includes(href)) found.push(href);
  };
  const scan = (text, inDescription) => {
    for (const m of text.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) if (IMG.test(m[1].split(/[#?]/)[0])) add(m[1], m[0], inDescription);
    // the small previews inside those links are the same pictures again
    text = text.replace(/<a\b[^>]*\bhref\s*=\s*["'][^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?["'][^>]*>[\s\S]*?<\/a>/gi, ' ');
    for (const m of text.matchAll(/<img\b[^>]*?\b(?:data-original|data-src|data-lazy-src|src)\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
      const tag = m[0], w = +(tag.match(/\bwidth\s*=\s*["']?(\d+)/i)?.[1] || 0), h = +(tag.match(/\bheight\s*=\s*["']?(\d+)/i)?.[1] || 0);
      if ((w && w < 120) || (h && h < 90)) continue; // icons and badges
      add(m[1], tag, inDescription);
    }
    for (const m of text.matchAll(/\[img\]\s*([^\s\[]+)\s*\[\/img\]|!\[[^\]]*\]\(([^)\s]+)\)|(https?:\/\/[^\s"'<>\[\]]+\.(?:jpe?g|png|webp))(?![\w/])/gi)) add(m[1] || m[2] || m[3], '', inDescription);
  };
  scan(part, at >= 0);
  if (at >= 0 && !found.length) scan(html, false);
  return found.slice(0, 16);
}
// Cloudflare-protected indexers (1337x, Uindex...) answer 403 to a plain request: ask FlareSolverr, as Prowlarr does
const clearance = new Map(); // site -> the pass FlareSolverr got for it
// Passes are kept on disk and refreshed in the background, so nobody waits for FlareSolverr while browsing
const PASS_FILE = path.join(process.env.DATA_DIR || '/data', 'indexer-passes.json');
const PASS_LIFE = 40 * 60e3;
fs.readFile(PASS_FILE, 'utf8').then((t) => { for (const [h, v] of Object.entries(JSON.parse(t))) clearance.set(h, v); }).catch(() => {});
const savePasses = () => fs.writeFile(PASS_FILE, JSON.stringify(Object.fromEntries(clearance))).catch(() => {});
async function solve(u) {
  return flareSlot(() => fetch(env('FLARESOLVERR_URL', 'http://flaresolverr:8191') + '/v1', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'request.get', url: u, maxTimeout: 45000 }), signal: AbortSignal.timeout(55000),
  }).then((x) => x.json()).catch(() => null));
}
function keepPass(host, fs2) {
  const c = (fs2?.solution?.cookies || []).filter((k) => k.name && k.value);
  if (!c.length || !fs2.solution.userAgent) return;
  clearance.set(host, { at: Date.now(), ua: fs2.solution.userAgent, cookie: c.map((k) => `${k.name}=${k.value}`).join('; ') });
  savePasses();
}
async function refreshPasses() {
  for (const [host, p] of [...clearance]) if (Date.now() - p.at > PASS_LIFE - 5 * 60e3) {
    const fs2 = await solve(`https://${host}/`);
    if (fs2?.status === 'ok') keepPass(host, fs2); else if (Date.now() - p.at > 6 * 3600e3) { clearance.delete(host); savePasses(); }
  }
}
setTimeout(() => refreshPasses().catch(() => {}), 20000);
setInterval(() => refreshPasses().catch(() => {}), 10 * 60e3);
async function openPage(u) {
  const tpb = u.match(/^https?:\/\/(?:www\.)?(?:thepiratebay\.\w+|tpb\.\w+)\/description\.php\?id=(\d+)/i);
  if (tpb) {
    // The Pirate Bay's page is an empty shell filled by script; its description comes from its own API
    const j = await fetch(`https://apibay.org/t.php?id=${tpb[1]}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (j) return { html: `<div class="description">${String(j.descr || '').replace(/</g, '&lt;')}</div>`, url: u };
  }
  const host = new URL(u).hostname;
  const get = (headers) => pageSlot(() => fetch(u, { headers: { Accept: 'text/html', ...headers }, redirect: 'follow', signal: AbortSignal.timeout(15000) })
    .then(async (x) => Object.assign(x, { body: x.ok ? (await x.text()).slice(0, 3_000_000) : '' })).catch(() => null));
  // A site FlareSolverr already got past: reuse its pass (cookie + browser name) and skip the browser
  const pass = clearance.get(host);
  if (pass && Date.now() - pass.at < 3 * 3600e3) {
    const x = await get({ 'User-Agent': pass.ua, Cookie: pass.cookie });
    if (x?.ok) return { html: x.body, url: x.url || u };
    clearance.delete(host); savePasses();
  }
  const r = await get({ 'User-Agent': UA });
  if (r?.ok) return { html: r.body, url: r.url || u };
  if (r && ![403, 429, 503].includes(r.status)) throw new HttpError(502, `The indexer's page didn't open (${r.status}).`);
  const fs = await flareSlot(async () => {
    // Another page of the same site may have got the pass while this one waited
    const p2 = clearance.get(host);
    if (p2 && p2 !== pass) { const x = await get({ 'User-Agent': p2.ua, Cookie: p2.cookie }); if (x?.ok) return { status: 'ok', solution: { response: x.body, url: x.url || u } }; }
    return null;
  }) || await solve(u);
  if (fs?.status === 'ok' && fs.solution?.response) {
    keepPass(host, fs);
    return { html: String(fs.solution.response).slice(0, 3_000_000), url: fs.solution.url || u };
  }
  throw new HttpError(502, r ? `The indexer's page is behind a bot check (${r.status}) that FlareSolverr couldn't get past.` : "Couldn't reach the indexer's page.");
}
// Checking a page runs in the background: the app gets an answer at once ("pending" for slow pages)
// and asks again, so a slow Cloudflare page never holds up a fast one
const picJobs = new Map();
function lookPictures(u) {
  if (!picJobs.has(u)) picJobs.set(u, (async () => {
    const indexer = infoSeen.get(u);
    try {
      const page = await openPage(u);
      const out = { pictures: picturesIn(page.html, page.url).map((p) => { remember(picSeen, p, 6000); return `/api/releases/picture?u=${encodeURIComponent(p)}`; }), page: u };
      learn(indexer, out.pictures.length);
      remember(picCache, u, 400, { at: Date.now(), out });
      return out;
    } catch (e) {
      const out = { pictures: [], error: e.message };
      remember(picCache, u, 400, { at: Date.now(), failed: true, out });
      return out;
    }
  })().finally(() => picJobs.delete(u)));
  return picJobs.get(u);
}
app.get('/api/releases/pictures', wrap(async (req) => {
  const u = String(req.query.u || '');
  if (MOCK) return { pictures: [] };
  if (!infoSeen.has(u)) throw new HttpError(404, 'Search again, then open the pictures.');
  const hit = picCache.get(u);
  if (hit && Date.now() - hit.at < (hit.failed ? 10 * 60e3 : PICS_TTL)) return hit.out;
  if (quiet(infoSeen.get(u))) return { pictures: [], quiet: true };
  const job = lookPictures(u);
  if (req.query.wait) return job;
  return (await Promise.race([job, new Promise((r) => setTimeout(r, 2500, null))])) || { pending: true };
}));
app.get('/api/releases/picture', async (req, res) => {
  const u = String(req.query.u || '');
  if (!picSeen.has(u)) return res.status(404).end();
  const r = await fetch(u, { headers: { 'User-Agent': UA, Referer: new URL(u).origin + '/' }, redirect: 'follow', signal: AbortSignal.timeout(20000) }).catch(() => null);
  const type = r?.headers.get('content-type') || '';
  if (!r?.ok || !type.startsWith('image/')) return res.status(404).end();
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 15e6) return res.status(413).end();
  res.set({ 'Content-Type': type, 'Cache-Control': 'private, max-age=86400' }).send(buf);
});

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

// A download reserves its full size as soon as it starts, so one that can't fit at all is refused.
// One that fits but leaves under 10 GB free still goes ahead, with a warning.
const gb = (n) => `${(n / 1024 ** 3).toFixed(1)} GB`;
const SPARE = 10 * 1024 ** 3;
async function ensureRoom(bytes) {
  const free = (await qbit('/api/v2/sync/maindata?rid=0')).server_state?.free_space_on_disk;
  if (!(bytes > 0) || free == null) return null;
  if (bytes > free) throw new HttpError(507, `Not enough room on D:. This needs ${gb(bytes)} and ${gb(free)} is free. Free up ${gb(bytes - free)} first.`);
  if (bytes + SPARE > free) return `Heads up: this leaves only ${gb(free - bytes)} free on D:.`;
  return null;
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
  const { downloadUrl, magnetUrl, stream, size, tmdbId, mediaType, vpnOk, title, episodes } = req.body || {};
  // Without the VPN, the person confirms once per session in the app; the server checks that they did
  const v = MOCK ? { on: false } : await more.vpn();
  if (!v.on && !vpnOk) throw new HttpError(428, 'The VPN is off. Confirm that you want to download without it.');
  best.record(String(stream || ''), String(title || '').slice(0, 300), Number(size), Math.max(1, Math.min(2000, Number(episodes) || 1))).catch(() => {});
  if (MOCK) return { ok: true };
  const warn = await ensureRoom(Number(size));
  const anime = stream === 'anime', kind = stream === 'tv' || (anime && mediaType !== 'movie') ? 'tv' : 'movie';
  if (stream === 'movies' || stream === 'tv' || (anime && tmdbId)) await ensureTracked(kind, tmdbId, anime);
  const category = anime ? (kind === 'tv' ? 'sonarr' : 'radarr') : QCATS[stream] || 'radiant';
  forgetLists();
  if (magnetUrl?.startsWith('magnet:')) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: magnetUrl, category } }); return { ok: true, warn }; }
  const got = await fetchRelease(downloadUrl || magnetUrl);
  if (got.magnet) { await qbit('/api/v2/torrents/add', { method: 'POST', form: { urls: got.magnet, category } }); return { ok: true, warn }; }
  const buf = got.torrent;
  const fd = new FormData();
  fd.append('torrents', new Blob([buf], { type: 'application/x-bittorrent' }), 'release.torrent');
  fd.append('category', category);
  await qbit('/api/v2/torrents/add', { method: 'POST', form: fd });
  return { ok: true, warn };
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
// Save to this device: the same file as Play, sent as a download
app.get('/api/download', async (req, res) => {
  if (!MOCK && !guestFile(req, req.query.file)) return res.status(403).json({ error: 'Guests can only save what was shared with them.' });
  if (!(await canDownload(req.user))) return res.status(403).json({ error: "Downloads aren't switched on for you. Ask the owner." });
  res.attachment(String(req.query.file || 'video').split('/').pop());
  (MOCK ? mock.stream(req, res) : media.stream(req, res)).catch((e) => { if (!res.headersSent) res.status(e.status || 500).json({ error: e.message }); });
});
app.get('/api/audio/:kind(music|audiobooks)', wrap(async (req) => {
  if (isGuest(req) && !req.user.libraries.includes('music')) throw new HttpError(403, "Music wasn't shared with you.");
  return MOCK ? mock.shelf(req.params.kind) : media.shelf(req.params.kind);
}));
// Lyrics for the song playing (see lyrics.js)
app.get('/api/lyrics', wrap(async (req) => {
  if (!MOCK && !guestFile(req, req.query.file)) throw new HttpError(403, 'Not one of your files.');
  return MOCK ? mock.lyrics() : lyricsOf(String(req.query.file || ''));
}));
app.get('/api/audio/cover', (req, res) => { media.cover(req, res).catch((e) => res.status(e.status || 500).end()); });

// ---- Books: EPUB, PDF and comics, read in Radiant ----
const mayRead = (req) => { if (isGuest(req) && !req.user.libraries.includes('books')) throw new HttpError(403, "Books weren't shared with you."); };
app.get('/api/books', wrap(async (req) => { mayRead(req); return books.list(); }));
const bookFile = (fn) => (req, res) => {
  try { mayRead(req); if (!MOCK && !guestFile(req, req.query.file)) throw new HttpError(403, 'Guests can only read what was shared with them.'); }
  catch (e) { return res.status(e.status || 403).json({ error: e.message }); }
  fn(req, res).catch((e) => { if (!res.headersSent) res.status(e.status || 500).json({ error: e.message }); });
};
app.get('/api/books/cover', bookFile(books.cover));
app.get('/api/books/file', async (req, res, next) => {
  if (req.query.dl && !(await canDownload(req.user))) return res.status(403).json({ error: "Saving isn't switched on for you. Ask the owner." });
  return bookFile(books.file)(req, res, next);
});
app.get('/api/books/page', bookFile(books.page));

// Deleting: look first, then delete for good
const dropper = drop({ call, qbit, lidarrOn: () => !!cfg.lidarr.key });
// Books, albums and audiobooks: { files, title }, with dry: true to only look
app.post('/api/remove/files', wrap(async (req) => {
  const { files, title, dry, whole } = req.body || {};
  if (MOCK) return mock.dropFiles(files, title, dry, whole);
  return dry ? dropper.plan(files, title, !!whole) : dropper.remove(files, title, !!whole);
}));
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
    return s.map((x) => ({ id: x.tmdbId || null, libId: x.id, type: 'tv', title: x.title, year: x.year, overview: x.overview, genres: x.genres || [], anime: x.seriesType === 'anime' || /\/anime\//.test(x.path || ''), size: x.statistics?.sizeOnDisk || 0, added: x.added, poster: img(x.images, 'poster'), backdrop: img(x.images, 'fanart'), have: x.statistics?.episodeFileCount ?? 0, total: x.statistics?.episodeCount ?? 0 }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }
  const m = await call('radarr', '/api/v3/movie');
  return m.map((x) => ({ id: x.tmdbId, libId: x.id, type: 'movie', title: x.title, year: x.year, overview: x.overview, genres: x.genres || [], size: x.sizeOnDisk || 0, added: x.movieFile?.dateAdded || x.added, quality: x.movieFile?.quality?.quality?.name || null, runtime: x.runtime || null, poster: img(x.images, 'poster'), backdrop: img(x.images, 'fanart'), have: x.hasFile ? 1 : 0, total: 1 }))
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

// Games worth a look before you search: the Steam store's own shelves (public, no key). Kept for an hour.
let shelves = null;
const STEAM_ART = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
const notAGame = /soundtrack|\bdlc\b|steam deck|season pass|artbook|\bsdk\b|dedicated server|playtest/i;
app.get('/api/games/discover', wrap(async () => {
  if (shelves && Date.now() - shelves.at < 3600e3) return shelves.data;
  const j = await fetch('https://store.steampowered.com/api/featuredcategories?cc=ca&l=english', { signal: AbortSignal.timeout(15000), headers: { 'Accept-Language': 'en' } })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!j) { if (shelves) return shelves.data; throw new HttpError(502, "Couldn't reach the Steam store for suggestions."); }
  const seen = new Set();
  const shelf = (key, title, note) => ({
    key, title, note,
    items: (j[key]?.items || []).filter((x) => x.type === 0 && x.name && !notAGame.test(x.name) && !seen.has(x.id) && seen.add(x.id)).map((x) => ({
      id: x.id, name: x.name.replace(/[™®©]/g, '').trim(),
      poster: `${STEAM_ART}/${x.id}/library_600x900.jpg`, wide: x.large_capsule_image || x.header_image || null, header: x.header_image || null,
      hero: `${STEAM_ART}/${x.id}/library_hero.jpg`, discount: x.discount_percent || 0,
    })),
  });
  const data = [shelf('top_sellers', 'Top sellers', 'What PC players are buying this week'), shelf('new_releases', 'New on PC', 'Just released'), shelf('specials', 'On sale', 'Big names, cheaper right now')].filter((s) => s.items.length);
  shelves = { at: Date.now(), data };
  return data;
}));
// Suggestions for music, audiobooks, books and games, and type-ahead for search boxes (see recs.js)
app.get('/api/recs/:kind(music|audiobooks|books|games)', wrap(async (req) => (MOCK ? mock.recs(req.params.kind) : recs.shelves(req.params.kind))));
// Manga and manhwa: where to read officially, and the watching list (see watch.js)
app.get('/api/where', wrap(async (req) => (MOCK ? mock.where(req.query) : watch.where({ id: req.query.id, title: req.query.title }))));
app.get('/api/watching', wrap(async () => (MOCK ? mock.watching() : watch.watching())));
app.post('/api/watching', wrap(async (req) => (MOCK ? mock.watchAdd(req.body || {}) : watch.add({ id: req.body?.id, title: req.body?.title }))));
app.delete('/api/watching/:id(\\d+)', wrap(async (req) => (MOCK ? mock.watchDrop(req.params.id) : watch.drop(req.params.id))));
const bookSearch = async (q) => {
  const query = new URLSearchParams({ query: q, type: 'search', limit: '100' });
  for (const c of ['7000', '7030']) query.append('categories', c);
  return (await call('prowlarr', `/api/v1/search?${query}`)).filter((r) => r.protocol === 'torrent');
};
if (!MOCK) { setTimeout(() => watch.check({ notify: notes.notify, search: bookSearch }).catch(() => {}), 5 * 60e3); setInterval(() => watch.check({ notify: notes.notify, search: bookSearch }).catch(() => {}), 12 * 3600e3); }
// A category page: the shelves one chip opens (Manga, Focus, Switch...)
app.get('/api/recs/:kind(music|audiobooks|books|games)/:topic([a-z]{2,20})', wrap(async (req) => (MOCK ? mock.recs(req.params.kind, req.params.topic) : recs.topic(req.params.kind, req.params.topic))));
app.get('/api/suggest', wrap(async (req) => {
  const kind = String(req.query.kind || ''), q = String(req.query.q || '');
  if (MOCK) return mock.suggest(kind, q);
  if (kind === 'all') {
    const [m, b, g] = await Promise.all(['music', 'books', 'games'].map((k) => recs.suggest(k, q).catch(() => [])));
    return { music: m.slice(0, 3), books: b.slice(0, 3), games: g.slice(0, 3) };
  }
  return recs.suggest(kind, q);
}));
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
// Where this page was opened from, port included (Tailscale Serve on :3001 doesn't pass the port along).
// The browser tells us its own address; we only trust it for this same host name.
const origin = (req, port) => {
  if (port) return `${req.protocol}://${req.hostname}:${port}`;
  try { const o = new URL(String(req.body?.origin || req.query?.origin || '')); if (/^https?:$/.test(o.protocol) && o.hostname === req.hostname) return o.origin; } catch {}
  const fp = req.get('x-forwarded-port');
  if (fp && !['80', '443'].includes(fp)) return `${req.protocol}://${req.hostname}:${fp}`;
  const host = req.get('host') || req.hostname;
  if (/:\d+$/.test(host) && !host.endsWith(':80') && !host.endsWith(':443')) return `${req.protocol}://${host}`;
  return `${req.protocol}://${req.hostname}${req.socket.localPort && ![80, 443].includes(req.socket.localPort) && !req.get('x-forwarded-proto') ? `:${req.socket.localPort}` : ''}`;
};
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
// ---- Watching in Radiant's own player ----
// Phones (iPhone above all) can't play MKV, HEVC or most anime files. Jellyfin converts them on the fly
// into HLS (H.264 + AAC, subtitles burned in when the audio isn't English), and Radiant passes it through
// on its own address. The browser gets a signed path for one item, never a Jellyfin token.
const signWatch = (o) => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return `${b}.${crypto.createHmac('sha256', cfg.secret).update('hls:' + b).digest('base64url')}`; };
const readWatch = (t) => {
  const [b, sig] = String(t || '').split('.');
  const want = b && crypto.createHmac('sha256', cfg.secret).update('hls:' + b).digest('base64url');
  if (!b || !sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const j = JSON.parse(Buffer.from(b, 'base64url').toString()); return j.exp > Date.now() ? j : null; } catch { return null; }
};
const watchTokens = new Map(); // session -> Jellyfin player token, kept server-side
const subFor = (src) => {
  const st = src?.MediaStreams || [], aud = st.find((x) => x.Type === 'Audio' && x.IsDefault) || st.find((x) => x.Type === 'Audio');
  const subs = st.filter((x) => x.Type === 'Subtitle');
  const forced = subs.find((x) => x.IsForced);
  if (aud && /^(eng|en)$/i.test(aud.Language || '')) return forced || null;
  return subs.find((x) => x.IsDefault) || subs.find((x) => /^(eng|en)$/i.test(x.Language || '')) || forced || subs[0] || null;
};
app.get('/api/watch', wrap(async (req) => {
  const rel = String(req.query.file || '');
  if (!MOCK && !guestFile(req, rel)) throw new HttpError(403, 'Guests can only watch what was shared with them.');
  if (MOCK) return { hls: null, skip: { intro: [3, 9], outro: [14, 24], from: 'demo' } };
  if (!jelly.ok()) return { hls: null };
  const item = await jelly.ensure(rel).catch(() => null);
  // Still not in Jellyfin: phones can't play most files as they are, so the player says to try again shortly
  if (!item) return { hls: null, pending: true };
  const src = await jelly.sources(item.Id).catch(() => null), st = src?.MediaStreams || [];
  const label = (x) => x.DisplayTitle || [x.Language, x.Codec].filter(Boolean).join(' ') || `Track ${x.Index}`;
  const audios = st.filter((x) => x.Type === 'Audio'), subsAll = st.filter((x) => x.Type === 'Subtitle');
  // Picked in the player's menu, or the best guess (English subtitles when the audio isn't English)
  const wantA = audios.find((x) => String(x.Index) === String(req.query.audio));
  const sub = req.query.sub === 'off' ? null : subsAll.find((x) => String(x.Index) === String(req.query.sub)) || (req.query.sub ? null : subFor(src));
  const session = crypto.randomBytes(9).toString('hex');
  watchTokens.set(session, { token: await jelly.linkToken(), exp: Date.now() + LINK_HOURS * 3600e3 });
  for (const [k, v] of watchTokens) if (v.exp < Date.now()) watchTokens.delete(k);
  const sig = signWatch({ i: item.Id, s: session, exp: Date.now() + LINK_HOURS * 3600e3 });
  // Quality: how big the stream is (the saved file stays as it is). Bitrates in bits per second.
  const Q = { 1080: [8e6, 1920, 1080, 192e3], 720: [3e6, 1280, 720, 160e3], 480: [1.2e6, 854, 480, 128e3], 360: [6e5, 640, 360, 96e3] };
  const [vb, mw, mh, ab] = Q[req.query.q] || Q[1080];
  const q = new URLSearchParams({
    MediaSourceId: src?.Id || item.Id, DeviceId: 'radiant-web-' + session, PlaySessionId: session,
    VideoCodec: 'h264', AudioCodec: 'aac', MaxStreamingBitrate: String(vb + ab), VideoBitrate: String(vb), AudioBitrate: String(ab), MaxWidth: String(mw), MaxHeight: String(mh), TranscodingMaxAudioChannels: '2',
    SegmentContainer: 'ts', MinSegments: '1', BreakOnNonKeyFrames: 'true', RequireAvc: 'false',
    ...(wantA ? { AudioStreamIndex: String(wantA.Index) } : {}),
    ...(sub ? { SubtitleStreamIndex: String(sub.Index), SubtitleMethod: 'Encode' } : { SubtitleStreamIndex: '-1' }),
  });
  const aNow = wantA || audios.find((x) => x.IsDefault) || audios[0];
  const skip = item.Type === 'Episode' ? await jelly.segments(item.Id).catch(() => null) : null;
  return {
    skip,
    hls: `/hls/${sig}/master.m3u8?${q}`,
    audio: audios.map((x) => ({ index: x.Index, label: label(x) })), audioOn: aNow ? aNow.Index : null,
    subs: subsAll.map((x) => ({ index: x.Index, label: label(x) })), subOn: sub ? sub.Index : 'off',
  };
}));
// Intro and credits times for the player, when it plays the file directly (no HLS)
app.get('/api/skip', wrap(async (req) => {
  const rel = String(req.query.file || '');
  if (!MOCK && !guestFile(req, rel)) throw new HttpError(403, 'Not one of your files.');
  if (MOCK) return { intro: [3, 9], outro: [14, 24], from: 'demo' };
  if (!jelly.ok()) return {};
  const item = await jelly.itemFor(rel).catch(() => null);
  return item?.Type === 'Episode' ? (await jelly.segments(item.Id).catch(() => ({}))) : {};
}));
// The HLS pass-through: only paths under this one video, with Radiant's token added on the way
app.get('/hls/:sig/*', async (req, res) => {
  const w = readWatch(req.params.sig), t = w && watchTokens.get(w.s);
  if (!w || !t) return res.status(410).send('This stream has ended. Press play again.');
  const rest = String(req.params[0] || '');
  if (!/^[\w./-]+$/.test(rest) || rest.includes('..')) return res.status(400).end();
  const q = new URLSearchParams(req.originalUrl.split('?')[1] || '');
  for (const k of [...q.keys()]) if (/^(api_?key|apikey|token)$/i.test(k)) q.delete(k);
  // Stop asking Jellyfin only when the player really hangs up (req 'close' fires as soon as a GET is read)
  const ctl = new AbortController(); res.on('close', () => { if (!res.writableFinished) ctl.abort(); });
  try {
    const t0 = Date.now(), pass = {};
    for (const h of ['range', 'if-range', 'if-none-match', 'if-modified-since']) if (req.get(h)) pass[h] = req.get(h);
    const r = await jelly.raw(`/Videos/${w.i}/${rest}?${q}`, t.token, ctl.signal, pass);
    // A slow or failed piece shows up in the container log (docker logs radiant), to find stalls
    const ms = Date.now() - t0; if (ms > 2500 || r.status >= 400) console.log(`hls ${rest.split('/').pop()} ${r.status} after ${ms} ms${pass.range ? ` (range ${pass.range})` : ''}`);
    res.status(r.status);
    const type = r.headers.get('content-type') || '';
    res.set('Cache-Control', 'no-store');
    if (/mpegurl/i.test(type) || rest.endsWith('.m3u8')) {
      // Jellyfin writes its own key into the playlists' links; take it out (the proxy adds it back)
      const body = (await r.text()).replace(/([?&])(api_?key|ApiKey)=[^&\s]*&?/gi, '$1').replace(/[?&](\s|$)/g, '$1');
      return res.type('application/vnd.apple.mpegurl').send(body);
    }
    if (type) res.type(type);
    for (const h of ['content-length', 'content-range', 'accept-ranges']) if (r.headers.get(h)) res.set(h, r.headers.get(h));
    if (!r.body) return res.end();
    const { Readable } = await import('node:stream');
    Readable.fromWeb(r.body).on('error', () => res.end()).pipe(res);
  } catch (e) { if (!res.headersSent) res.status(502).send("Couldn't reach Jellyfin."); }
});

// What a VLC link opens: one file, while its link is valid. No sign-in: the link is the permission.
app.get('/play/:token/:name', (req, res) => {
  const file = readLink(req.params.token);
  if (!file) return res.status(410).send('This link has expired. Make a new one in Radiant.');
  req.query.file = file;
  media.stream(req, res).catch((e) => res.status(e.status || 500).send(e.message));
});

// ---- TorBox: cached releases play straight away, or save to the library at full speed with no seeding ----
// Once a TorBox save is on disk, Radarr, Sonarr or Lidarr sorts it into the library
async function tbSaved(job, rel) {
  const { stream, kind } = job.meta || {};
  const ROUTE = { movies: ['radarr', 'DownloadedMoviesScan'], tv: ['sonarr', 'DownloadedEpisodesScan'], anime: kind === 'tv' ? ['sonarr', 'DownloadedEpisodesScan'] : ['radarr', 'DownloadedMoviesScan'], music: ['lidarr', 'DownloadedAlbumsScan'] }[stream];
  if (ROUTE) await call(ROUTE[0], `/api/${ROUTE[0] === 'lidarr' ? 'v1' : 'v3'}/command`, { method: 'POST', body: { name: ROUTE[1], path: `/data/${rel.replace(/^\/+/, '')}`, importMode: 'Move' } });
  forgetLists();
  await notes.notify({ title: '⚡ Saved from TorBox', message: `${job.name || 'Download'} is in your library${ROUTE ? ' (being sorted now)' : ''}.`, tags: ['zap'], kind: 'download' }).catch(() => {});
}
const tbx = torboxKit({ dataDir: env('DATA_DIR', '/data'), mediaDir: path.resolve(process.env.MEDIA_DIR || '/media'), onSaved: tbSaved });
const tbSign = (id, fileId) => { const body = Buffer.from(JSON.stringify({ i: id, f: fileId, exp: Date.now() + LINK_HOURS * 3600e3 })).toString('base64url'); return `${body}.${crypto.createHmac('sha256', cfg.secret).update('tb:' + body).digest('base64url')}`; };
const tbRead = (t) => {
  const [body, sig] = String(t || '').split('.');
  if (!body || !sig) return null;
  const want = crypto.createHmac('sha256', cfg.secret).update('tb:' + body).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const d = JSON.parse(Buffer.from(body, 'base64url').toString()); return d.exp > Date.now() ? d : null; } catch { return null; }
};
// Guests: who added which TorBox item (they may only open their own), and how many they added today
const tbOwner = new Map(), TB_USE = path.join(env('DATA_DIR', '/data'), 'torbox-usage.json');
let tbUse = null;
const tbUseLoad = async () => (tbUse ??= await fs.readFile(TB_USE, 'utf8').then(JSON.parse).catch(() => ({})));
async function tbGuard(req, { adding = false } = {}) {
  if (req.user?.role !== 'guest') return;
  if (!(await tbAllowed(req.user))) throw new HttpError(403, "TorBox isn't switched on for you. Ask the owner.");
  if (!adding) return;
  const { daily } = MOCK ? { daily: 10 } : await shares.torboxFor(req.user.share), u = await tbUseLoad(), day = new Date().toISOString().slice(0, 10);
  const me = u[req.user.id]?.day === day ? u[req.user.id] : (u[req.user.id] = { day, n: 0 });
  if (me.n >= daily) throw new HttpError(429, `You've used today's ${daily} TorBox picks. More tomorrow, or ask the owner.`);
  me.n++; fs.writeFile(TB_USE, JSON.stringify(u)).catch(() => {});
}
const tbMine = (req, id) => { if (req.user?.role === 'guest' && tbOwner.get(String(id)) !== req.user.id) throw new HttpError(403, 'Not one of yours.'); };
app.get('/api/torbox', wrap(async (req) => {
  if (req.user?.role === 'guest') return { connected: await tbAllowed(req.user), canSave: false, guest: true };
  return MOCK ? mock.torbox() : { ...(await tbx.status()), canSave: await tbx.writable() };
}));
app.post('/api/torbox/key', wrap(async (req) => (MOCK ? { connected: true, plan: 'Essential' } : tbx.setKey(req.body?.key))));
app.delete('/api/torbox/key', wrap(async () => (MOCK ? { connected: false } : tbx.forget())));
app.post('/api/torbox/cached', wrap(async (req) => {
  await tbGuard(req);
  const hashes = (req.body?.hashes || []).slice(0, 300);
  if (MOCK) return { cached: hashes.filter((h, i) => i % 3 === 0) };
  if (!(await tbx.key())) return { cached: [] };
  return { cached: await tbx.cached(hashes) };
}));
app.post('/api/torbox/add', wrap(async (req) => {
  const b = req.body || {}, downloadUrl = b.downloadUrl ?? b.downloadurl, magnetUrl = b.magnetUrl ?? b.magneturl, { title, hash } = b; // older TV apps sent lowercase names
  await tbGuard(req, { adding: true });
  if (MOCK) { tbOwner.set('1', req.user?.id); return { id: 1 }; }
  // A cached release is known by its hash, so a magnet made from it is enough (and much faster than fetching a .torrent)
  const magnet = magnetUrl?.startsWith('magnet:') ? magnetUrl : /^[a-f0-9]{40}$/i.test(String(hash || '')) ? `magnet:?xt=urn:btih:${String(hash).toLowerCase()}&dn=${encodeURIComponent(String(title || '').slice(0, 200))}` : null;
  // Guests only ever add from a magnet (cached releases); fetching a .torrent from an indexer stays the owner's
  if (req.user?.role === 'guest' && !magnet) throw new HttpError(400, 'This release has no magnet link.');
  const got = magnet ? { magnet } : await fetchRelease(downloadUrl || magnetUrl);
  const made = await tbx.add(got, title, { mine: true });
  tbOwner.set(String(made.id), req.user?.id);
  return made;
}));
app.get('/api/torbox/item/:id', wrap(async (req) => { await tbGuard(req); tbMine(req, req.params.id); return MOCK ? mock.torboxItem() : tbx.item(req.params.id); }));
app.delete('/api/torbox/item/:id', wrap(async (req) => { if (!MOCK) await tbx.remove(req.params.id); return { ok: true }; }));
// What is in the TorBox account (owner only: guests are not allowed on this path)
app.get('/api/torbox/account', wrap(async () => (MOCK || !(await tbx.key()) ? [] : tbx.account())));
// A link VLC (or the browser) can open. It points back at Radiant, which hands out the CDN link, so the key never leaves.
app.post('/api/torbox/play', wrap(async (req) => {
  const { id, name } = req.body || {}, fileId = req.body?.fileId ?? req.body?.fileid;
  if (id == null || fileId == null) throw new HttpError(400, 'Which file?');
  await tbGuard(req); tbMine(req, id);
  return { url: `${origin(req)}/tb/${tbSign(id, fileId)}/${encodeURIComponent(String(name || 'video').slice(0, 120))}` };
}));
app.get('/tb/:token/:name', async (req, res) => {
  const d = tbRead(req.params.token);
  if (!d) return res.status(410).send('This link has expired. Make a new one in Radiant.');
  try { res.redirect(302, MOCK ? '/api/stream?file=media/movies/demo.mkv' : await tbx.link(d.i, d.f)); } catch (e) { res.status(502).send(e.message); }
});
app.post('/api/torbox/save', wrap(async (req) => {
  const { id, fileIds, title, stream, tmdbId, mediaType } = req.body || {};
  if (MOCK) return { id: String(id), name: title, total: 1, got: 1, state: 'done' };
  const anime = stream === 'anime', kind = stream === 'tv' || (anime && mediaType !== 'movie') ? 'tv' : 'movie';
  if ((stream === 'movies' || stream === 'tv' || anime) && tmdbId) await ensureTracked(kind, tmdbId, anime).catch(() => {});
  return tbx.save(id, fileIds, { title, meta: { stream, kind } });
}));
// Audio and subtitle languages: for one file being played, or for the top of a list (filled in as they're read)
app.get('/api/torbox/tracks/:id/:fileId', wrap(async (req) => (await tbGuard(req), tbMine(req, req.params.id), MOCK ? { file: 'Demo.Movie.mkv', audio: [{ lang: 'eng', ch: 6 }, { lang: 'hin', ch: 2 }], subs: [{ lang: 'eng' }, { lang: 'spa', forced: true }], read: true } : tbx.tracks(req.params.id, req.params.fileId))));
app.post('/api/torbox/langs', wrap(async (req) => {
  await tbGuard(req);
  const list = (req.body?.items || []).slice(0, 40);
  if (MOCK) return Object.fromEntries(list.slice(0, 5).map((x, i) => [x.hash, { audio: [{ lang: 'eng' }, ...(i % 2 ? [{ lang: 'hin' }] : [])], subs: [{ lang: 'eng' }], read: true }]));
  return tbx.langsFor(list, 5);
}));
// Saving a library film to a guest's device without using the home connection: if the release it came from is
// cached on TorBox, hand out TorBox's copy of the very same file (matched by size) instead of sending it from this PC.
const fastMemo = new Map();
app.get('/api/download/fast', wrap(async (req) => {
  const rel = String(req.query.file || ''), type = req.query.type === 'tv' ? 'tv' : 'movie', tmdbId = Number(req.query.id);
  if (!MOCK && !guestFile(req, rel)) throw new HttpError(403, 'Guests can only save what was shared with them.');
  if (!(await canDownload(req.user))) throw new HttpError(403, "Downloads aren't switched on for you. Ask the owner.");
  if (MOCK || !(await tbAllowed(req.user)) || !tmdbId) return { url: null };
  const memo = fastMemo.get(rel);
  if (memo && Date.now() - memo.at < 6 * 3600e3) return { url: memo.id ? `${origin(req)}/tb/${tbSign(memo.id, memo.fileId)}/${encodeURIComponent(path.basename(rel))}` : null };
  const size = (await fs.stat(path.join(path.resolve(process.env.MEDIA_DIR || '/media'), rel)).catch(() => null))?.size;
  if (!size) return { url: null };
  // The torrents this title was grabbed from (Radarr/Sonarr history), newest first
  let hashes = [];
  try {
    if (type === 'movie') {
      const [m] = await call('radarr', '/api/v3/movie', { query: { tmdbId } });
      if (m) hashes = (await call('radarr', '/api/v3/history/movie', { query: { movieId: m.id, eventType: 'grabbed' } })).map((h) => h.downloadId);
    } else {
      const ser = (await call('sonarr', '/api/v3/series')).find((x) => x.tmdbId === tmdbId);
      if (ser) hashes = (await call('sonarr', '/api/v3/history/series', { query: { seriesId: ser.id, eventType: 'grabbed' } })).map((h) => h.downloadId);
    }
  } catch { /* Radarr or Sonarr not answering: send it from the PC */ }
  hashes = [...new Set(hashes.filter((h) => /^[a-f0-9]{40}$/i.test(h || '')).map((h) => h.toLowerCase()))].slice(0, 6);
  const hot = hashes.length ? await tbx.cached(hashes).catch(() => []) : [];
  for (const h of hot) {
    await tbGuard(req, { adding: true });
    const made = await tbx.add({ magnet: `magnet:?xt=urn:btih:${h}` }, path.basename(rel), { mine: true }).catch(() => null);
    if (!made) continue;
    let it = null;
    for (let i = 0; i < 8; i++) { it = await tbx.item(made.id).catch(() => null); if (it?.ready) break; await new Promise((r) => setTimeout(r, 1500)); }
    const f = it?.ready && it.files.find((x) => x.size === size);
    if (f) { fastMemo.set(rel, { at: Date.now(), id: made.id, fileId: f.id }); return { url: `${origin(req)}/tb/${tbSign(made.id, f.id)}/${encodeURIComponent(path.basename(rel))}` }; }
    tbx.remove(made.id);
  }
  fastMemo.set(rel, { at: Date.now(), id: null });
  return { url: null };
}));
app.get('/api/torbox/jobs', wrap(async () => (MOCK ? [] : tbx.jobs())));
app.delete('/api/torbox/jobs/:id', wrap(async (req) => { if (!MOCK) await tbx.cancel(req.params.id); return { ok: true }; }));
app.post('/api/torbox/jobs/:id/retry', wrap(async (req) => (MOCK ? {} : tbx.retry(req.params.id))));

// ---- Share library (Wizarr + guest logins) ----
// ---- The public link for guests (Tailscale Funnel to the guest view), and which countries may open it ----
const REMOTE_FILE = path.join(env('DATA_DIR', '/data'), 'remote.json');
let remote = { publicUrl: null, countries: ['CA', 'IN'] };
fs.readFile(REMOTE_FILE, 'utf8').then((t) => { remote = { ...remote, ...JSON.parse(t) }; }).catch(() => {});
const suggestedPublic = () => (cfg.tailscale ? `https://${cfg.tailscale}:8443` : null);
app.get('/api/remote', wrap(async () => ({ ...remote, suggested: suggestedPublic() })));
app.post('/api/remote', wrap(async (req) => {
  const b = req.body || {};
  if ('publicUrl' in b) {
    const u = String(b.publicUrl || '').trim().replace(/\/+$/, '');
    if (u && !/^https:\/\/[a-z0-9.-]+(:\d{2,5})?$/i.test(u)) throw new HttpError(400, 'Use a link like https://name.example.ts.net:8443');
    remote.publicUrl = u || null;
  }
  if (Array.isArray(b.countries)) remote.countries = [...new Set(b.countries.map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))].slice(0, 30);
  await fs.mkdir(path.dirname(REMOTE_FILE), { recursive: true }); await fs.writeFile(REMOTE_FILE, JSON.stringify(remote));
  return { ...remote, suggested: suggestedPublic() };
}));
const shares = shareKit({ users, jellyfin: jelly, guestBase: () => remote.publicUrl });
app.get('/api/share/options', wrap(async () => (MOCK ? mock.shareOptions() : shares.options())));
app.post('/api/share', wrap(async (req) => (MOCK ? mock.shareMade(req.body) : shares.create(req.body || {}, req))));
app.get('/api/shares', wrap(async () => (MOCK ? mock.shares() : shares.list())));
app.post('/api/shares/:id/torbox', wrap(async (req) => (MOCK ? { ok: true, torbox: req.body?.on !== false, tbDaily: Number(req.body?.daily) || 10 } : shares.setTorbox(req.params.id, req.body || {}))));
app.post('/api/shares/:id/downloads', wrap(async (req) => {
  if (MOCK) return { ok: true, downloads: !!req.body?.on };
  const r = await shares.setDownloads(req.params.id, req.body?.on);
  shares.jellyfinDownloaders().then((d) => jelly.enforce(d)).catch(() => {});
  return r;
}));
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
// Which version is running, so open apps can reload themselves after an update (no sign-in needed: it's only a number)
app.get('/version', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ version: updater.VERSION }); });
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Static app
const dist = path.join(__dirname, '..', 'dist');
app.use('/assets', express.static(path.join(dist, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(dist, { maxAge: '1h', index: false }));
app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });

const port = Number(env('PORT', '3000'));
app.listen(port, () => console.log(`Radiant ${updater.VERSION} on :${port}${MOCK ? ' (mock data)' : ''}`));
// The guest address: the same app, but only guests can sign in, and only to watch
// The guest door. Skipped while an update is being test-started (the running Radiant already holds this port),
// and a port that's taken is logged instead of stopping Radiant.
if (cfg.guestPort && cfg.guestPort !== port && !process.env.UPDATE_TEST) {
  app.listen(cfg.guestPort, () => console.log(`Guest view on :${cfg.guestPort}`)).on('error', (e) => console.log(`Guest view not started (port ${cfg.guestPort}): ${e.code || e.message}`));
}
if (!MOCK) {
  updater.schedule();
  ix.boot().catch((e) => console.log('indexers:', e.message));
  more.start();
  picks.begin(); stk.begin();
  // Share expiry, VLC link expiry, and watch-only rules for shared Jellyfin accounts
  // Downloads and the library share one drive (hardlinks), so adding a finished download takes no space.
  // Radarr and Sonarr still refuse when free space is under the file's size, and the cleanup app then deletes
  // the download as stuck. Keep that check off.
  const noSpaceCheck = async (svc) => {
    const c = await call(svc, '/api/v3/config/mediamanagement');
    if (c && c.copyUsingHardlinks !== false && !c.skipFreeSpaceCheckWhenImporting) await call(svc, `/api/v3/config/mediamanagement/${c.id}`, { method: 'PUT', body: { ...c, skipFreeSpaceCheckWhenImporting: true } });
  };
  const upkeep = () => { for (const svc of ['radarr', 'sonarr']) noSpaceCheck(svc).catch(() => {}); shares.sweep().catch(() => {}); jelly.sweep().catch(() => {}); shares.jellyfinDownloaders().catch(() => new Set()).then((d) => jelly.enforce(d)).catch(() => {}); };
  setTimeout(upkeep, 20000); setInterval(upkeep, 10 * 60 * 1000);
  tbx.resume().catch((e) => console.log('torbox resume:', e.message)); // finish saves a restart interrupted
  // The nightly indexer check runs once a day after 03:30
  let lastNight = null;
  setInterval(() => {
    const d = new Date(), day = d.toDateString();
    if (d.getHours() * 60 + d.getMinutes() >= 210 && lastNight !== day && !ix.running()) { lastNight = day; ix.nightly().catch((e) => console.log('nightly:', e.message)); }
  }, 10 * 60 * 1000);
}

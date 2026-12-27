// "Share library": watch-only access for someone else, and "Shared with": who has it, and Revoke.
// One share = a Wizarr invite (a Plex share and/or a Jellyfin account)
//           + a Radiant guest login (Library and players only, enforced in auth.js).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LIBRARIES } from './auth.js';

const DATA = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA, 'shares.json');
const env = (k, d = '') => (process.env[k] ?? d).trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
// Library names on Plex and Jellyfin for each kind Radiant offers
const SERVER_NAMES = { movies: ['movies', 'films'], tv: ['tv shows', 'shows', 'tv'], anime: ['anime'], music: ['music'], books: ['books'] };

export default function share({ users, jellyfin, guestBase = () => null, log = console.log }) {
  const W = { url: env('WIZARR_URL', 'http://wizarr:5690'), key: env('WIZARR_API_KEY') };
  let db = null;
  const load = async () => (db ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ shares: [] })));
  const save = async () => { await fs.mkdir(DATA, { recursive: true }); await fs.writeFile(FILE, JSON.stringify(db, null, 1)); };

  async function wz(p, { method = 'GET', body } = {}) {
    if (!W.key) throw fail(503, "Wizarr isn't connected to Radiant yet (no WIZARR_API_KEY).");
    const r = await fetch(W.url + '/api' + p, { method, headers: { 'X-API-Key': W.key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) })
      .catch(() => { throw fail(502, "Couldn't reach Wizarr."); });
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch {}
    if (!r.ok && r.status !== 404) throw fail(r.status, `Wizarr: ${j?.error || j?.message || t.slice(0, 160)}`);
    return r.status === 404 ? null : j;
  }

  // Where people open things: the Tailscale name when there is one (works at home and away), else the LAN address
  const base = (port, req) => {
    // The guest view's public link (Tailscale Funnel), when one is set: invites then work without Tailscale
    if (port === 3001 && guestBase()) return guestBase();
    const ts = env('TAILSCALE_HOST');
    if (ts) return port === 443 ? `https://${ts}` : `https://${ts}:${port}`;
    const host = env('LAN_IP') || req?.hostname || 'localhost';
    return `http://${host}:${port}`;
  };

  async function options() {
    const [servers, libs] = await Promise.all([wz('/servers'), wz('/libraries')]);
    return {
      servers: (servers?.servers || []).filter((s) => s.verified).map((s) => ({ id: s.id, name: s.name, type: s.server_type })),
      libraries: Object.entries(LIBRARIES).map(([id, name]) => ({ id, name, on: (libs?.libraries || []).filter((l) => SERVER_NAMES[id].includes(String(l.name).toLowerCase())).map((l) => l.server_id ?? l.server?.id).filter(Boolean) })),
    };
  }

  async function create({ name, days, libraries, servers, downloads }, req) {
    name = String(name || '').trim().slice(0, 40);
    if (!name) throw fail(400, 'Say who this is for.');
    days = Number(days);
    if (![1, 7, 30, 90, 365, 0].includes(days)) throw fail(400, 'Pick how long the access lasts.');
    libraries = (Array.isArray(libraries) ? libraries : []).filter((l) => l in LIBRARIES);
    if (!libraries.length) throw fail(400, 'Pick at least one library to share.');
    const want = new Set(Array.isArray(servers) ? servers : ['plex', 'jellyfin', 'radiant']);
    const expires = days ? Date.now() + days * 864e5 : null;
    const s = { id: 's_' + crypto.randomBytes(5).toString('hex'), name, created: Date.now(), expires, libraries, servers: [...want], downloads: downloads !== false };

    // 1. Plex and Jellyfin through Wizarr: downloads only if this share allows them; no live TV, no uploads
    const media = [...want].filter((x) => x === 'plex' || x === 'jellyfin');
    if (media.length) {
      const [sv, lb] = await Promise.all([wz('/servers'), wz('/libraries')]);
      const ids = (sv?.servers || []).filter((x) => x.verified && media.includes(x.server_type)).map((x) => x.id);
      if (!ids.length) throw fail(503, 'Wizarr has no Plex or Jellyfin server connected.');
      const libIds = (lb?.libraries || []).filter((l) => libraries.some((k) => SERVER_NAMES[k].includes(String(l.name).toLowerCase()))).map((l) => l.id);
      const inv = await wz('/invitations', { method: 'POST', body: {
        server_ids: ids, library_ids: libIds, expires_in_days: days === 1 || days === 7 ? days : 30,
        duration: days ? String(days) : 'unlimited', unlimited: !days, allow_downloads: s.downloads, allow_live_tv: false, allow_mobile_uploads: false,
      } });
      const i = inv?.invitation || {};
      s.wizarr = { id: i.id, code: i.code, url: `${base(5690, req)}${i.url || `/j/${i.code}`}` };
    }
    // 2. A Radiant guest login, made when they open the join link
    if (want.has('radiant')) {
      const code = await users.addInvite({ shareId: s.id, libraries, expires });
      s.radiant = { url: `${base(3001, req)}/#/join/${code}` };
    }
    await load(); db.shares.unshift(s); await save();
    return s;
  }

  // Who has access now, from Wizarr's invites and accounts and Radiant's guests
  async function list() {
    await load();
    const [inv, wu] = await Promise.all([wz('/invitations').catch(() => null), wz('/users').catch(() => null)]);
    const invites = inv?.invitations || [], accounts = wu?.users || [];
    const guests = await users.guests();
    const now = Date.now();
    return Promise.all(db.shares.map(async (s) => {
      const i = s.wizarr && invites.find((x) => x.id === s.wizarr.id || x.code === s.wizarr.code);
      const usedBy = i ? accountsFor(i, accounts) : [];
      const g = guests.filter((x) => x.share === s.id);
      return {
        id: s.id, name: s.name, created: s.created, expires: s.expires, expired: !!(s.expires && s.expires < now), libraries: s.libraries, servers: s.servers, downloads: s.downloads !== false, torbox: s.torbox !== false, tbDaily: Number.isFinite(s.tbDaily) ? s.tbDaily : 10,
        invite: s.wizarr ? { url: s.wizarr.url, status: i ? i.status || (i.used_at ? 'used' : 'pending') : 'gone' } : null,
        radiant: s.radiant ? { url: s.radiant.url, joined: g.filter((x) => x.name).map((x) => x.name) } : null,
        accounts: usedBy.map((a) => ({ name: a.username, server: a.server_type || a.server })),
      };
    }));
  }
  // Wizarr's invite list names the account that used it; match it to the account list.
  function accountsFor(i, accounts) {
    const by = i.used_by, out = [];
    const ids = [].concat(by || []).map((x) => (typeof x === 'object' && x ? x.id ?? x.username : x));
    for (const a of accounts) if (ids.includes(a.id) || ids.includes(a.username)) out.push(a);
    if (i.users) for (const u of [].concat(i.users)) { const a = accounts.find((x) => x.id === (u.id ?? u) || x.username === (u.username ?? u)); if (a && !out.includes(a)) out.push(a); }
    return out;
  }

  // One click: the invite, their Plex share or Jellyfin account, and their Radiant login all go
  async function revoke(id) {
    await load();
    const s = db.shares.find((x) => x.id === id);
    if (!s) throw fail(404, 'That share is already gone.');
    const done = { plexJellyfin: 0, radiant: 0 };
    if (s.wizarr) {
      const [inv, wu] = await Promise.all([wz('/invitations').catch(() => null), wz('/users').catch(() => null)]);
      const i = (inv?.invitations || []).find((x) => x.id === s.wizarr.id || x.code === s.wizarr.code);
      const accounts = i ? accountsFor(i, wu?.users || []) : [];
      for (const a of accounts) {
        await wz(`/users/${a.id}`, { method: 'DELETE' }).then(() => done.plexJellyfin++).catch((e) => log('revoke wizarr user:', e.message));
        // Belt and braces for Jellyfin: the account itself goes too
        if ((a.server_type || '').toLowerCase() === 'jellyfin' && jellyfin) await jellyfin.deleteUser(a.username).catch(() => {});
      }
      if (i) await wz(`/invitations/${i.id}`, { method: 'DELETE' }).catch(() => {});
    }
    done.radiant = await users.removeShare(s.id);
    db.shares = db.shares.filter((x) => x.id !== id); await save();
    return { ok: true, ...done };
  }

  // Saving to their own device: on unless switched off for that person (shares made before this setting count as on)
  async function allowsDownloads(id) {
    await load();
    const s = db.shares.find((x) => x.id === id);
    return !!s && s.downloads !== false && !(s.expires && s.expires < Date.now());
  }
  async function setDownloads(id, on) {
    await load();
    const s = db.shares.find((x) => x.id === id);
    if (!s) throw fail(404, 'That share is gone.');
    s.downloads = !!on; await save();
    return { ok: true, downloads: s.downloads };
  }
  // TorBox for a share's guests: streaming and saving to their own device through the owner's TorBox (on by default),
  // with a daily cap on new items so one person can't use up the plan
  async function torboxFor(id) {
    await load();
    const s = db.shares.find((x) => x.id === id);
    if (!s || (s.expires && s.expires < Date.now())) return { on: false, daily: 0 };
    return { on: s.torbox !== false, daily: Number.isFinite(s.tbDaily) ? s.tbDaily : 10 };
  }
  async function setTorbox(id, { on, daily } = {}) {
    await load();
    const s = db.shares.find((x) => x.id === id);
    if (!s) throw fail(404, 'That share is gone.');
    if (typeof on === 'boolean') s.torbox = on;
    if ([3, 5, 10, 20, 50].includes(Number(daily))) s.tbDaily = Number(daily);
    await save();
    return { ok: true, torbox: s.torbox !== false, tbDaily: Number.isFinite(s.tbDaily) ? s.tbDaily : 10 };
  }
  // The Jellyfin accounts whose share allows downloads, so Jellyfin's own Download button works for them
  async function jellyfinDownloaders() {
    const all = await list();
    return new Set(all.filter((s) => s.downloads && !s.expired).flatMap((s) => s.accounts.filter((a) => String(a.server).toLowerCase() === 'jellyfin').map((a) => a.name)));
  }

  // Expired shares are revoked by themselves, once an hour
  async function sweep() {
    await load();
    for (const s of db.shares.filter((x) => x.expires && x.expires < Date.now())) await revoke(s.id).catch((e) => log('share expiry:', e.message));
  }

  return { options, create, list, revoke, sweep, base, allowsDownloads, setDownloads, torboxFor, setTorbox, jellyfinDownloaders };
}

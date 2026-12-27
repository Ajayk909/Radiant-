// Who is signed in, and what they may do.
// The owner signs in with RADIANT_PASSWORD (and RADIANT_ADMIN_USER, default "admin").
// Guests get their own login from a share invite and can only watch: every API route
// they may use is listed in GUEST_ROUTES below, and everything else answers 403 on the server.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA, 'users.json');
const DAY = 24 * 3600e3;

// What a guest may call. Anything not here is refused for guests, on any port.
export const GUEST_ROUTES = [
  ['GET', /^\/api\/session$/], ['POST', /^\/api\/login$/], ['POST', /^\/api\/logout$/], ['POST', /^\/api\/join$/], ['GET', /^\/api\/join\/[\w-]+$/],
  ['GET', /^\/api\/me$/],
  ['GET', /^\/api\/library\/(movies|tv)$/],
  ['GET', /^\/api\/files$/],
  ['GET', /^\/api\/stream$/], ['GET', /^\/api\/download$/], ['GET', /^\/api\/watch$/], ['GET', /^\/api\/skip$/],
  ['GET', /^\/api\/audio\/music$/], ['GET', /^\/api\/audio\/cover$/], ['GET', /^\/api\/lyrics$/],
  ['GET', /^\/api\/books$/], ['GET', /^\/api\/books\/(cover|file|page)$/],
  ['POST', /^\/api\/vlc$/],
  // Their own profile (continue watching, history) and asking the owner for a title
  ['GET', /^\/api\/progress$/], ['POST', /^\/api\/progress$/], ['GET', /^\/api\/profile$/], ['POST', /^\/api\/profile\/forget$/],
  ['GET', /^\/api\/asks$/], ['GET', /^\/api\/asks\/search$/], ['POST', /^\/api\/asks$/], ['DELETE', /^\/api\/asks\/[a-f0-9]{10}$/],
  // The whole catalogue, the same one the owner browses (looking only: nothing here downloads or changes anything)
  ['GET', /^\/api\/trending$/], ['GET', /^\/api\/discover\/(movies|tv|anime)$/], ['GET', /^\/api\/search$/], ['GET', /^\/api\/suggest$/],
  ['GET', /^\/api\/details\/(movie|tv)\/\d+$/], ['GET', /^\/api\/similar\/(movie|tv)\/\d+$/], ['GET', /^\/api\/recs\/(music|audiobooks|books|games)(\/[a-z]{2,20})?$/],
  // TorBox, when the owner allows it for their share: cached releases only, streamed or saved to their own device.
  // Indexer results, qBittorrent and saving to the owner's PC stay owner-only (the handlers check source=torbox).
  ['GET', /^\/api\/torbox$/], ['GET', /^\/api\/releases$/], ['POST', /^\/api\/torbox\/(cached|add|play|langs)$/],
  ['GET', /^\/api\/torbox\/item\/\d+$/], ['GET', /^\/api\/torbox\/tracks\/\d+\/\d+$/], ['GET', /^\/api\/download\/fast$/],
  // The TV app: signing their TV in with its code, and getting the app
  ['POST', /^\/api\/tv\/approve$/], ['GET', /^\/api\/tv\/app$/], ['POST', /^\/api\/tv\/start$/], ['GET', /^\/api\/tv\/poll$/],
];
export const guestMay = (method, p) => GUEST_ROUTES.some(([m, re]) => (m === method || (m === 'GET' && method === 'HEAD')) && re.test(p));

// The libraries a share can include, and the folders under /data/media each one covers.
export const LIBRARIES = { movies: 'Movies', tv: 'Shows', anime: 'Anime', music: 'Music', books: 'Books' };
export const FOLDERS = { movies: ['media/movies'], tv: ['media/tv'], anime: ['media/anime'], music: ['media/music'], books: ['media/books'] };

export default function auth({ secret, password, adminName = 'admin', mock = false }) {
  let db = null;
  const load = async () => (db ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ users: [] })));
  const save = async () => { await fs.mkdir(DATA, { recursive: true }); await fs.writeFile(FILE, JSON.stringify(db, null, 1)); };

  const hash = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const sign = (s) => crypto.createHmac('sha256', secret).update(s).digest('base64url');
  const legacy = () => crypto.createHmac('sha256', secret).update('radiant-session-v1').digest('hex');

  // Session cookie: v2.<payload>.<signature>. The owner's 2.2 cookie still works.
  function issue(user, days = 30) {
    const body = Buffer.from(JSON.stringify({ u: user.id, r: user.role, v: user.v || 0, exp: Date.now() + days * DAY })).toString('base64url');
    return `v2.${body}.${sign(body)}`;
  }
  // A sign-in for another device of the same person (the TV app): same rules, a longer life
  async function issueFor(user, days) {
    if (user.id === 'owner') return issue({ id: 'owner', role: 'admin' }, days);
    const u = (await load()).users.find((x) => x.id === user.id);
    if (!u || u.disabled) throw Object.assign(new Error('Your sign-in has changed. Sign in again first.'), { status: 401 });
    return issue({ id: u.id, role: u.role, v: u.v || 0 }, days);
  }
  async function who(req) {
    const u = await fromCookie(req);
    // Demo mode with no password: whoever has no (valid) sign-in is the owner, so a demo guest can still be shown
    return u || (mock && !password ? { id: 'owner', name: adminName, role: 'admin' } : null);
  }

  async function fromCookie(req) {
    // The browser sends the cookie; the TV app sends the same sign-in as a bearer token
    const bearer = /^Bearer\s+(v2\.[\w-]+\.[\w-]+)$/.exec(String(req.get?.('authorization') || ''))?.[1];
    const t = String(req.cookies?.radiant || bearer || '');
    if (t && same(t, legacy())) return { id: 'owner', name: adminName, role: 'admin' };
    const [v, body, sig] = t.split('.');
    if (v !== 'v2' || !body || !sig || !same(sig, sign(body))) return null;
    let s; try { s = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
    if (!s.exp || s.exp < Date.now()) return null;
    if (s.u === 'owner') return { id: 'owner', name: adminName, role: 'admin' };
    const u = (await load()).users.find((x) => x.id === s.u);
    // A revoked, expired or changed guest is signed out at once
    if (!u || u.disabled || (u.expires && u.expires < Date.now()) || (u.v || 0) !== s.v) return null;
    return { id: u.id, name: u.name, role: u.role, libraries: u.libraries || [], expires: u.expires || null, share: u.share || null };
  }

  async function login(name, pw) {
    name = String(name || '').trim();
    if (!name || name.toLowerCase() === adminName.toLowerCase()) {
      if (password && same(pw, password)) return { id: 'owner', name: adminName, role: 'admin' };
      return null;
    }
    const u = (await load()).users.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!u || !u.hash || u.disabled) return null;
    if (u.expires && u.expires < Date.now()) return null;
    return same(hash(pw, u.salt), u.hash) ? { id: u.id, name: u.name, role: u.role, v: u.v || 0 } : null;
  }

  // Guests are made by a share: first a join code, then the guest picks a name and password.
  async function addInvite({ shareId, libraries, expires }) {
    await load();
    const code = crypto.randomBytes(12).toString('base64url');
    db.users.push({ id: 'g_' + crypto.randomBytes(6).toString('hex'), role: 'guest', name: null, share: shareId, code, libraries, expires, created: Date.now(), v: 0 });
    await save();
    return code;
  }
  async function inviteInfo(code) {
    const u = (await load()).users.find((x) => x.code && x.code === code && !x.name);
    if (!u || (u.expires && u.expires < Date.now())) return null;
    return { libraries: u.libraries, expires: u.expires };
  }
  async function join(code, name, pw) {
    await load();
    name = String(name || '').trim();
    if (!/^[\p{L}\p{N} ._-]{2,32}$/u.test(name)) throw Object.assign(new Error('Pick a name of 2 to 32 letters or numbers.'), { status: 400 });
    if (String(pw || '').length < 8) throw Object.assign(new Error('Use a password of at least 8 characters.'), { status: 400 });
    if (name.toLowerCase() === adminName.toLowerCase() || db.users.some((x) => x.name && x.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error('That name is taken. Pick another.'), { status: 409 });
    const u = db.users.find((x) => x.code && x.code === code && !x.name);
    if (!u || (u.expires && u.expires < Date.now())) throw Object.assign(new Error('This invite link has expired or was already used.'), { status: 410 });
    u.name = name; u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hash(pw, u.salt); u.code = null; u.joined = Date.now();
    await save();
    return { id: u.id, name: u.name, role: u.role, v: u.v || 0 };
  }
  async function byShareFn(shareId) { return (await load()).users.filter((x) => x.share === shareId); }
  async function removeShare(shareId) { await load(); const before = db.users.length; db.users = db.users.filter((x) => x.share !== shareId); await save(); return before - db.users.length; }
  async function guests() { return (await load()).users.filter((x) => x.role === 'guest'); }

  return { who, login, issue, issueFor, addInvite, inviteInfo, join, byShare: byShareFn, removeShare, guests };
}

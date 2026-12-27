// The Radiant TV app (Roku): signing a TV in with a short code, and the app itself as a zip for side-loading.
//
// Signing in: the TV asks for a code (POST /api/tv/start) and gets a 6-letter code plus a secret only it knows.
// Someone signed in to Radiant (owner or guest) types the code on their phone (POST /api/tv/approve). The TV keeps
// asking (GET /api/tv/poll) and, once approved, gets its own long sign-in for that same person.
//
// The app: the files in server/tv/roku, zipped on the fly with this server's address written into source/config.brs.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROKU = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tv', 'roku');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const CODE_MIN = 10;

export default function tvKit({ secret, issueFor }) {
  const codes = new Map(); // code -> { key, at, user, token, name }
  const sweep = () => { for (const [c, v] of codes) if (Date.now() - v.at > CODE_MIN * 60e3) codes.delete(c); };

  function start() {
    sweep();
    if (codes.size > 500) throw Object.assign(new Error('Too many TVs are signing in right now. Try again in a minute.'), { status: 429 });
    let code;
    do code = Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join(''); while (codes.has(code));
    const key = crypto.randomBytes(18).toString('base64url');
    codes.set(code, { key, at: Date.now(), token: null });
    return { code, key, minutes: CODE_MIN };
  }
  const tidy = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  async function approve(code, user) {
    sweep();
    const c = codes.get(tidy(code));
    if (!c) throw Object.assign(new Error("That code isn't right or has run out. Check the TV for a new one."), { status: 404 });
    if (c.token) return { ok: true, name: c.name };
    c.token = await issueFor(user, 180);
    c.name = user.name; c.role = user.role;
    return { ok: true, name: user.name };
  }
  function poll(code, key) {
    const c = codes.get(tidy(code));
    if (!c) return { gone: true };
    const a = Buffer.from(String(key || '')), b = Buffer.from(c.key);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { gone: true };
    if (!c.token) return { waiting: true };
    codes.delete(tidy(code));
    return { token: c.token, name: c.name, role: c.role };
  }

  // A download link for the app that needs no sign-in for a little while (so the Roku's own install page can fetch it)
  const sig = (s) => crypto.createHmac('sha256', secret).update(`tvapp:${s}`).digest('base64url').slice(0, 24);
  function appLink(server, name) {
    const body = Buffer.from(JSON.stringify({ s: server, n: name, exp: Date.now() + 3600e3 })).toString('base64url');
    return `${body}.${sig(body)}`;
  }
  function readLink(t) {
    const [body, s] = String(t || '').split('.');
    if (!body || !s || s.length !== 24 || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(sig(body)))) return null;
    try { const d = JSON.parse(Buffer.from(body, 'base64url').toString()); return d.exp > Date.now() ? d : null; } catch { return null; }
  }

  async function files(dir = ROKU, rel = '') {
    const out = [];
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name), r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) out.push(...await files(p, r));
      else out.push({ name: r, data: await fs.readFile(p) });
    }
    return out;
  }
  const brsString = (s) => `"${String(s).replace(/"/g, '""')}"`;
  async function appZip({ server, name, version }) {
    const list = await files();
    const config = `' Written by Radiant when this copy of the app was downloaded.\nfunction RadiantConfig() as object\n    return { server: ${brsString(server.replace(/\/+$/, ''))}, name: ${brsString(name || 'Radiant')}, version: ${brsString(version || '')} }\nend function\n`;
    const out = list.filter((f) => f.name !== 'source/config.brs');
    out.push({ name: 'source/config.brs', data: Buffer.from(config) });
    // The Roku shows build_version from the manifest; keep it in step with Radiant's own version
    const m = out.find((f) => f.name === 'manifest');
    if (m && version) {
      const [maj = 1, min = 0, bld = 0] = String(version).split('.').map((x) => Number(x) || 0);
      m.data = Buffer.from(m.data.toString().replace(/^major_version=.*$/m, `major_version=${maj}`).replace(/^minor_version=.*$/m, `minor_version=${min}`).replace(/^build_version=.*$/m, `build_version=${bld}`));
    }
    return zip(out);
  }

  return { start, approve, poll, appLink, readLink, appZip };
}

// ---- A small zip writer (stored, no compression: Roku accepts it and the app is tiny) ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  const d = new Date(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const e of entries) {
    const name = Buffer.from(e.name), data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, name, data);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

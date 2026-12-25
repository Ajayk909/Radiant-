// Jellyfin: short-lived stream links for VLC, watch-only rules for shared accounts, library refresh.
// The API key stays here. A VLC link carries a token of a separate, hidden "radiant-player" user,
// made for that one link and signed out (deleted) after a few hours.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const TOKENS = path.join(DATA, 'vlc-links.json');
const PLAYER = path.join(DATA, 'jellyfin-player.json');
const env = (k, d = '') => (process.env[k] ?? d).trim();
const HOURS = 6;
const fail = (status, msg) => Object.assign(new Error(msg), { status });

export default function jellyfin({ log = console.log } = {}) {
  const J = { url: env('JELLYFIN_URL', 'http://jellyfin:8096'), key: env('JELLYFIN_API_KEY') };
  const ok = () => !!J.key;
  const auth = (token, device = 'radiant-server') => `MediaBrowser Client="Radiant", Device="Radiant", DeviceId="${device}", Version="2.3.0"${token ? `, Token="${token}"` : ''}`;
  async function jf(p, { method = 'GET', body, token = J.key, device } = {}) {
    if (!ok()) throw fail(503, "Jellyfin isn't connected to Radiant yet (no JELLYFIN_API_KEY).");
    const r = await fetch(J.url + p, { method, headers: { Authorization: auth(token, device), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) })
      .catch(() => { throw fail(502, "Couldn't reach Jellyfin."); });
    const t = await r.text();
    if (!r.ok) throw fail(r.status, `Jellyfin: ${t.slice(0, 160) || r.status}`);
    return t ? JSON.parse(t) : null;
  }

  // ---- Items by file path (Radiant's paths are relative to /data; Jellyfin sees /data/media) ----
  let index = { at: 0, byPath: new Map() };
  async function reindex() {
    const d = await jf('/Items?Recursive=true&IncludeItemTypes=Movie,Episode,Audio&Fields=Path,ParentIndexNumber,IndexNumber,SeriesName&EnableImages=false&EnableUserData=false');
    index = { at: Date.now(), byPath: new Map((d.Items || []).filter((i) => i.Path).map((i) => [i.Path, i])) };
  }
  async function itemFor(rel) {
    const p = '/data/' + String(rel).replace(/^\/+/, '');
    if (Date.now() - index.at > 5 * 60e3 || !index.byPath.has(p)) await reindex().catch((e) => log('jellyfin index:', e.message));
    return index.byPath.get(p) || null;
  }
  // A file Jellyfin hasn't added yet (a fresh download): ask it to scan just that file, then wait up to ~20 s
  const asked = new Map();
  async function ensure(rel) {
    const have = await itemFor(rel);
    if (have) return have;
    const p = '/data/' + String(rel).replace(/^\/+/, '');
    if (Date.now() - (asked.get(p) || 0) > 60e3) {
      asked.set(p, Date.now());
      await jf('/Library/Media/Updated', { method: 'POST', body: { Updates: [{ Path: p, UpdateType: 'Created' }] } }).catch((e) => log('jellyfin scan:', e.message));
    }
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      await reindex().catch(() => {});
      if (index.byPath.has(p)) return index.byPath.get(p);
    }
    return null;
  }

  // ---- The hidden player user, and one token per link ----
  async function player() {
    let p = await fs.readFile(PLAYER, 'utf8').then(JSON.parse).catch(() => null);
    const users = await jf('/Users');
    let u = users.find((x) => x.Name === 'radiant-player');
    if (!u || !p) {
      if (u) await jf(`/Users/${u.Id}`, { method: 'DELETE' });
      p = { password: crypto.randomBytes(24).toString('base64url') };
      u = await jf('/Users/New', { method: 'POST', body: { Name: 'radiant-player', Password: p.password } });
      await fs.writeFile(PLAYER, JSON.stringify(p));
    }
    // Hidden, plays everything, can't download, change anything or sign in to the web page from a list
    const pol = (await jf(`/Users/${u.Id}`)).Policy;
    await jf(`/Users/${u.Id}/Policy`, { method: 'POST', body: { ...pol, IsAdministrator: false, IsHidden: true, EnableAllFolders: true, EnableMediaPlayback: true, EnableContentDownloading: false, EnableSyncTranscoding: false, EnableMediaConversion: false, EnableContentDeletion: false, EnableLiveTvAccess: false, EnableLiveTvManagement: false, EnableRemoteControlOfOtherUsers: false, EnableSharedDeviceControl: false, EnablePublicSharing: false, EnableRemoteAccess: true } });
    return { name: 'radiant-player', password: p.password };
  }
  async function linkToken() {
    const p = await player(), device = 'radiant-vlc-' + crypto.randomBytes(6).toString('hex');
    const r = await jf('/Users/AuthenticateByName', { method: 'POST', token: null, device, body: { Username: p.name, Pw: p.password } });
    const list = await fs.readFile(TOKENS, 'utf8').then(JSON.parse).catch(() => []);
    list.push({ device, exp: Date.now() + HOURS * 3600e3 });
    await fs.writeFile(TOKENS, JSON.stringify(list));
    return r.AccessToken;
  }
  // Links older than a few hours stop working: their device (and so the token) is removed
  async function sweep() {
    const list = await fs.readFile(TOKENS, 'utf8').then(JSON.parse).catch(() => []);
    const keep = [];
    for (const t of list) {
      if (t.exp > Date.now()) { keep.push(t); continue; }
      await jf(`/Devices?id=${encodeURIComponent(t.device)}`, { method: 'DELETE' }).catch((e) => { if (e.status !== 404) { keep.push(t); log('vlc sweep:', e.message); } });
    }
    await fs.writeFile(TOKENS, JSON.stringify(keep)).catch(() => {});
  }

  // ---- Shared accounts stay watch-only, whatever was clicked in Jellyfin; downloads only for shares that allow them ----
  async function enforce(downloaders = new Set()) {
    if (!ok()) return 0;
    let n = 0;
    for (const u of await jf('/Users')) {
      const p = u.Policy || {};
      if (p.IsAdministrator || u.Name === 'radiant-player') continue;
      const dl = downloaders.has(u.Name);
      if (!!p.EnableContentDownloading !== dl || p.EnableSyncTranscoding || p.EnableMediaConversion || p.EnableContentDeletion || p.EnableLiveTvManagement) {
        await jf(`/Users/${u.Id}/Policy`, { method: 'POST', body: { ...p, EnableContentDownloading: dl, EnableSyncTranscoding: false, EnableMediaConversion: false, EnableContentDeletion: false, EnableLiveTvManagement: false } });
        n++;
      }
    }
    return n;
  }
  async function deleteUser(name) {
    const u = (await jf('/Users')).find((x) => x.Name === name && !x.Policy?.IsAdministrator && x.Name !== 'radiant-player');
    if (u) await jf(`/Users/${u.Id}`, { method: 'DELETE' });
    return !!u;
  }
  const refresh = () => jf('/Library/Refresh', { method: 'POST' });
  const users = () => jf('/Users');

  // ---- Watching in a browser: Jellyfin turns any file into a stream phones can play (HLS, H.264 + AAC) ----
  async function sources(id) {
    const d = await jf(`/Items/${id}/PlaybackInfo`, { method: 'POST', body: {} });
    return d?.MediaSources?.[0] || null;
  }
  // Where the intro and the credits are, in seconds: Jellyfin's media segments (the Intro Skipper plugin
  // makes these) first, then the episode's chapter names ("Opening", "OP", "Ending", "ED", "Credits")
  const segMemo = new Map();
  async function segments(id) {
    if (segMemo.has(id)) return segMemo.get(id);
    const T = (t) => (Number(t) || 0) / 1e7, out = { intro: null, outro: null, from: null };
    const seg = await jf(`/MediaSegments/${id}?includeSegmentTypes=Intro&includeSegmentTypes=Outro&includeSegmentTypes=Preview`).catch(() => null);
    for (const x of seg?.Items || []) {
      const span = [T(x.StartTicks), T(x.EndTicks)];
      if (x.Type === 'Intro' && !out.intro && span[1] - span[0] > 10) { out.intro = span; out.from = 'Jellyfin'; }
      if ((x.Type === 'Outro' || x.Type === 'Preview') && span[1] - span[0] > 10) out.outro = out.outro ? [Math.min(out.outro[0], span[0]), Math.max(out.outro[1], span[1])] : span;
    }
    if (!out.intro || !out.outro) {
      const it = (await jf(`/Items?Ids=${id}&Fields=Chapters&EnableImages=false`).catch(() => null))?.Items?.[0];
      const ch = (it?.Chapters || []).map((c) => ({ at: T(c.StartPositionTicks), name: String(c.Name || '').trim() })).sort((a, b) => a.at - b.at);
      const end = (i) => (ch[i + 1] ? ch[i + 1].at : it?.RunTimeTicks ? T(it.RunTimeTicks) : null);
      ch.forEach((c, i) => {
        if (!out.intro && /^(op|opening|intro|introduction|main title|opening song|opening credits)\b/i.test(c.name) && end(i) && end(i) - c.at > 15 && end(i) - c.at < 240) { out.intro = [c.at, end(i)]; out.from ||= 'chapters'; }
        if (!out.outro && /^(ed|ending|end credits|credits|outro|ending song|ending credits)\b/i.test(c.name) && c.at > 60) { out.outro = [c.at, end(i) || c.at + 90]; out.from ||= 'chapters'; }
      });
    }
    if (segMemo.size > 2000) segMemo.clear();
    segMemo.set(id, out);
    return out;
  }
  // One request to Jellyfin with a player token, for the HLS proxy. The token never goes to the browser.
  const raw = (p, token, signal, extra = {}) => fetch(J.url + p, { headers: { ...extra, Authorization: auth(token) }, signal });

  return { ok, itemFor, ensure, linkToken, sweep, enforce, deleteUser, refresh, users, sources, raw, segments };
}

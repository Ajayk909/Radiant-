// Each person's own Radiant: where they are in what they watch (continue watching, history), and what they asked for.
// The owner is "owner"; each friend is their guest id. Everything is kept in DATA_DIR, nowhere else.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA, 'people.json');
const KEEP = 300; // watched items kept per person
const fail = (status, msg) => Object.assign(new Error(msg), { status });

let db = null;
const load = async () => (db ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ watch: {}, asks: [] })));
let writing = null;
const save = async () => { // one write at a time; progress arrives every few seconds
  if (writing) return writing;
  writing = (async () => { await fs.mkdir(DATA, { recursive: true }); await fs.writeFile(FILE + '.tmp', JSON.stringify(db)); await fs.rename(FILE + '.tmp', FILE); })().finally(() => { writing = null; });
  return writing;
};
const clip = (s, n = 200) => String(s ?? '').slice(0, n);

// ---- Watching ----
// One entry per file: { file, at, dur, done, updated, id, type, title, poster, label }
export async function progress(user, b) {
  await load();
  const file = clip(b.file, 600);
  if (!file) throw fail(400, 'Which file?');
  const list = (db.watch[user] ??= []);
  const at = Math.max(0, Number(b.at) || 0), dur = Math.max(0, Number(b.dur) || 0);
  const done = dur > 0 && at >= dur - Math.min(120, dur * 0.07);
  const was = list.find((x) => x.file === file);
  const item = {
    file, at: done ? 0 : Math.floor(at), dur: Math.floor(dur), done: done || !!was?.done && at < 30 ? done || false : done, updated: Date.now(),
    id: Number(b.id) || was?.id || null, type: ['movie', 'tv'].includes(b.type) ? b.type : was?.type || null,
    title: clip(b.title || was?.title, 160), poster: /^https?:\/\/|^\//.test(String(b.poster || '')) ? clip(b.poster, 400) : was?.poster || null, label: clip(b.label || was?.label, 120),
    started: was?.started || Date.now(), finished: done ? Date.now() : was?.finished || null,
  };
  db.watch[user] = [item, ...list.filter((x) => x !== was)].slice(0, KEEP);
  await save();
  return { at: item.at, done: item.done };
}
export async function placeOf(user, file) {
  await load();
  const x = (db.watch[user] || []).find((y) => y.file === file);
  return { at: x && !x.done ? x.at : 0 };
}
// Continue watching: started, not finished, newest first, one per title (the latest episode)
export async function profile(user) {
  await load();
  const list = db.watch[user] || [], seen = new Set(), cont = [];
  for (const x of list) {
    if (x.done || x.at < 30) continue;
    const k = x.id ? `${x.type}:${x.id}` : x.file;
    if (seen.has(k)) continue;
    seen.add(k); cont.push(x);
  }
  return { continue: cont.slice(0, 20), history: list.filter((x) => x.done || x.at >= 30).slice(0, 60) };
}
export async function forgetItem(user, file) { await load(); db.watch[user] = (db.watch[user] || []).filter((x) => x.file !== file); await save(); return profile(user); }

// ---- Asking for a title ----
export async function ask(user, name, b) {
  await load();
  const type = b.type === 'tv' ? 'tv' : 'movie', tmdbId = Number(b.id);
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) throw fail(400, 'Pick a title from the list.');
  const open = db.asks.find((x) => x.type === type && x.tmdbId === tmdbId && x.status === 'waiting');
  if (open) { if (!open.who.some((w) => w.user === user)) { open.who.push({ user, name }); await save(); } return { item: open, fresh: false }; }
  if (db.asks.filter((x) => x.who[0].user === user && x.status === 'waiting').length >= 15) throw fail(429, 'You already have 15 requests waiting. Wait for the owner to answer some.');
  const item = { id: crypto.randomBytes(5).toString('hex'), type, tmdbId, title: clip(b.title, 160), year: Number(b.year) || null, poster: /^https?:\/\//.test(String(b.poster || '')) ? clip(b.poster, 400) : null, who: [{ user, name }], status: 'waiting', at: Date.now() };
  db.asks.unshift(item); db.asks = db.asks.slice(0, 400);
  await save();
  return { item, fresh: true };
}
export async function asks(user) { await load(); return user ? db.asks.filter((x) => x.who.some((w) => w.user === user)) : db.asks; }
export async function findAsk(id) { await load(); return db.asks.find((x) => x.id === id) || null; }
export async function decide(id, ok, note) {
  await load();
  const a = db.asks.find((x) => x.id === id);
  if (!a) throw fail(404, 'That request is gone.');
  if (a.status !== 'waiting') return { item: a, already: true };
  a.status = ok ? 'approved' : 'declined'; a.decided = Date.now(); if (note) a.note = clip(note, 200);
  await save();
  return { item: a, already: false };
}
export async function cancel(user, id) {
  await load();
  const a = db.asks.find((x) => x.id === id);
  if (!a || a.status !== 'waiting') throw fail(404, 'That request is gone.');
  a.who = a.who.filter((w) => w.user !== user);
  if (!a.who.length) db.asks = db.asks.filter((x) => x !== a);
  await save();
  return asks(user);
}
// For the owner's Sharing page: each friend's latest watching and open requests
export async function friends(ids) {
  await load();
  return Object.fromEntries(ids.map((id) => {
    const list = db.watch[id] || [];
    return [id, { last: list[0]?.updated || null, watching: list.filter((x) => !x.done && x.at >= 30).slice(0, 6), watched: list.filter((x) => x.done).length, recent: list.slice(0, 12), waiting: db.asks.filter((a) => a.status === 'waiting' && a.who.some((w) => w.user === id)).length }];
  }));
}

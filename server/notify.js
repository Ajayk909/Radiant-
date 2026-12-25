// Notifications: sent to your phone through ntfy, and kept as a short list that Radiant shows.
import fs from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(process.env.DATA_DIR || '/data', 'events.json');
const URL_ = (process.env.NTFY_URL || 'http://ntfy:80').replace(/\/$/, '');
const TOPIC = (process.env.NTFY_TOPIC || '').trim();
let list = null;
const load = async () => (list ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => []));

// kind: download | indexers | disk | scan | safety | request. Only `title` and `message` are needed.
// actions: ntfy buttons, e.g. [{ action: 'http', label: 'Approve', url, method: 'POST', clear: true }]
export async function notify({ title, message, tags = [], priority = 3, kind = 'info', click, actions } = {}) {
  await load();
  const ev = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), kind, title, message };
  list = [ev, ...list].slice(0, 150);
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(list)).catch(() => {});
  if (TOPIC) {
    await fetch(URL_, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ topic: TOPIC, title, message, tags, priority, ...(click ? { click } : {}), ...(actions?.length ? { actions } : {}) }),
    }).catch(() => {});
  }
  return ev;
}

export async function recent() { return load(); }
export const topic = () => TOPIC;
export async function test() { return notify({ title: 'Radiant', message: 'Notifications work. You will hear from Radiant here.', tags: ['wave'], kind: 'info' }); }

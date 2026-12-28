import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import torbox from '../server/torbox.js';

const DATA = Buffer.alloc(300000, 7);
let mode = 'ok', ranges = [];
const json = (data) => new Response(JSON.stringify({ success: true, data }), { headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (u, o = {}) => {
  u = new URL(u);
  if (u.pathname.endsWith('/mylist')) return json({ id: 5, name: 'Film', download_finished: true, files: [{ id: 0, short_name: 'Film.mkv', name: 'x/Film.mkv', size: DATA.length }] });
  if (u.pathname.endsWith('/requestdl')) return json('https://cdn.test/file');
  if (u.pathname.endsWith('/controltorrent')) return json(null);
  const from = Number(/bytes=(\d+)-/.exec(o.headers?.Range || '')?.[1] || 0);
  ranges.push(from);
  const body = new ReadableStream({
    start(c) {
      if (mode === 'stall') { c.enqueue(new Uint8Array(DATA.subarray(from, from + 100000))); o.signal?.addEventListener('abort', () => { try { c.error(new Error('aborted')); } catch {} }); return; }
      c.enqueue(new Uint8Array(DATA.subarray(from))); c.close();
    },
  });
  return new Response(body, { status: from ? 206 : 200 });
};

const setup = (onSaved) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-'));
  process.env.TORBOX_KEY = 'x'.repeat(20);
  return { dir, make: () => torbox({ dataDir: dir, mediaDir: dir, onSaved, log: () => {}, idleMs: 5000 }), file: path.join(dir, 'torrents', 'torbox', 'Film', 'Film.mkv') };
};
const until = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timed out'); };

test('a save finishes on its own and is sorted once', async () => {
  mode = 'ok'; ranges = [];
  const seen = [];
  const s = setup(async (job, rel) => seen.push(rel)), t = s.make();
  const [a, b] = [await t.save(5, [0], {}), await t.save(5, [0], {})];
  assert.equal(a.id, b.id);
  await until(() => t.jobs()[0].state === 'done');
  assert.deepEqual(fs.readFileSync(s.file), DATA);
  assert.deepEqual(seen, ['torrents/torbox/Film']);
  assert.equal(ranges.length, 1, 'pressing save twice downloads once');
});

test('after a restart it carries on where it stopped', async () => {
  mode = 'stall'; ranges = [];
  const s = setup(async () => {}), first = s.make();
  await first.save(5, [0], {});
  await until(() => fs.existsSync(s.file + '.part') && fs.statSync(s.file + '.part').size === 100000);
  const list = path.join(s.dir, 'torbox-saves.json');
  await until(() => fs.existsSync(list));
  mode = 'ok';
  const second = s.make();
  await second.resume();
  await until(() => second.jobs()[0]?.state === 'done');
  assert.deepEqual(ranges, [0, 100000]);
  assert.deepEqual(fs.readFileSync(s.file), DATA);
});

test('cancel stops it and clears the half file', async () => {
  mode = 'stall'; ranges = [];
  const s = setup(async () => {}), t = s.make();
  await t.save(5, [0], {});
  await until(() => fs.existsSync(s.file + '.part'));
  await t.cancel(5);
  assert.deepEqual(t.jobs(), []);
  assert.equal(fs.existsSync(s.file + '.part'), false);
});

test('a half file left by an older version is cleared at start, finished files stay', async () => {
  const s = setup(async () => {}), folder = path.dirname(s.file), other = path.join(s.dir, 'torrents', 'torbox', 'Done');
  fs.mkdirSync(folder, { recursive: true }); fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(s.file + '.part', 'half'); fs.writeFileSync(path.join(other, 'Kept.mkv'), 'whole');
  await s.make().resume();
  assert.equal(fs.existsSync(folder), false);
  assert.equal(fs.existsSync(path.join(other, 'Kept.mkv')), true);
});

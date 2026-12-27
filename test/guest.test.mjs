// A guest may watch, and nothing else: every other API route must answer 403, on both addresses.
// Runs the real server in demo mode with a throwaway data folder: node --test test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guestMay } from '../server/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(here, '..', 'server', 'index.js');
const PORT = 3990 + Math.floor(Math.random() * 5), GUEST = PORT + 10;
const OWNER_PW = crypto.randomBytes(12).toString('hex'), GUEST_PW = crypto.randomBytes(12).toString('hex');
let dir, proc;

// Every route the server declares, read from its source so a new route can't slip past this test
const SRC = fs.readFileSync(SERVER, 'utf8');
const ROUTES = [...SRC.matchAll(/app\.(get|post|put|delete|patch)\('(\/api\/[^']+)'/g)].map(([, m, p]) => [m.toUpperCase(), p]);
const SAMPLE = { hash: 'a'.repeat(40), step: 'network', code: 'nope', id: '1', name: 'x', action: 'pause', kind: 'movies', type: 'movie' };
const fill = (p) => p.replace(/:(\w+)(\((?:[^()]|\([^()]*\))*\))?/g, (_, k, re) => (re?.includes('demo') ? 'demo' : SAMPLE[k] ?? 'x'));

async function call(port, method, p, cookie, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: method === 'GET' || method === 'HEAD' ? undefined : JSON.stringify(body || {}), signal: AbortSignal.timeout(10000) });
  if (p.endsWith('/progress') || r.headers.get('content-type')?.includes('event-stream')) r.body?.cancel().catch(() => {});
  else await r.arrayBuffer().catch(() => {});
  return r;
}
async function signIn(port, name, password) {
  const r = await call(port, 'POST', '/api/login', null, { name, password });
  assert.equal(r.status, 200, `sign-in as ${name || 'owner'} on :${port}`);
  return r.headers.get('set-cookie').split(';')[0];
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radiant-test-'));
  const salt = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify({ users: [{ id: 'g_test', role: 'guest', name: 'Testguest', share: 's1', libraries: ['movies', 'tv'], expires: Date.now() + 864e5,
    salt, hash: crypto.scryptSync(GUEST_PW, salt, 32).toString('hex'), v: 0 }] }));
  proc = spawn(process.execPath, [SERVER], { env: { ...process.env, MOCK: '1', PORT: String(PORT), GUEST_PORT: String(GUEST), DATA_DIR: dir, RADIANT_PASSWORD: OWNER_PW, RADIANT_SECRET: crypto.randomBytes(32).toString('hex') }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/healthz`)).ok && (await fetch(`http://127.0.0.1:${GUEST}/healthz`)).ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not start');
});
after(() => { proc?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test('the server declares routes for every area', () => {
  assert.ok(ROUTES.length > 60, `found ${ROUTES.length} routes`);
  for (const p of ['/api/grab', '/api/request', '/api/indexers/find', '/api/share', '/api/setup/:step', '/api/downloads/:hash/:action', '/api/picker']) {
    assert.ok(ROUTES.some(([, x]) => x === p || x.startsWith(p)), `route ${p} exists`);
  }
});

for (const [label, port] of [['main address', PORT], ['guest address', GUEST]]) {
  test(`guest gets 403 on every download, request, indexer and admin route (${label})`, async () => {
    const cookie = await signIn(port, 'Testguest', GUEST_PW);
    const refused = [], wrong = [];
    for (const [m, raw] of ROUTES) {
      const p = fill(raw), r = await call(port, m, p, cookie);
      // Releases: guests may only ask for TorBox's cached list, never the indexers (checked just below)
      if (p === '/api/releases') { if (r.status !== 403) wrong.push(`${m} ${p} (indexers) -> ${r.status}`); continue; }
      if (guestMay(m, p)) { if (r.status === 403 && !/files|stream|vlc|cover|books/.test(p)) // books need the Books library shared
        wrong.push(`${m} ${p} -> ${r.status} (should be allowed)`); continue; }
      if (r.status === 403) refused.push(p); else wrong.push(`${m} ${p} -> ${r.status}`);
    }
    assert.deepEqual(wrong, [], 'routes a guest could reach');
    assert.ok(refused.length > 55, `${refused.length} routes refused`);
  });
  test(`guest can search TorBox but not the indexers (${label})`, async () => {
    const cookie = await signIn(port, 'Testguest', GUEST_PW);
    assert.equal((await call(port, 'GET', '/api/releases?q=dune&stream=movies', cookie)).status, 403, 'indexer releases');
    assert.equal((await call(port, 'GET', '/api/releases?q=dune&stream=movies&source=raw', cookie)).status, 403, 'any other source');
    assert.equal((await call(port, 'GET', '/api/releases?q=dune&stream=movies&source=torbox', cookie)).status, 200, 'TorBox list');
    for (const p of ['/api/torbox/key', '/api/torbox/save']) assert.equal((await call(port, 'POST', p, cookie)).status, 403, p);
    assert.equal((await call(port, 'GET', '/api/torbox/jobs', cookie)).status, 403, 'TorBox jobs');
  });
}

test('a guest can see the libraries shared with them', async () => {
  const cookie = await signIn(GUEST, 'Testguest', GUEST_PW);
  const me = await fetch(`http://127.0.0.1:${GUEST}/api/me`, { headers: { Cookie: cookie } }).then((r) => r.json());
  assert.equal(me.role, 'guest');
  assert.deepEqual(me.libraries, ['movies', 'tv']);
  assert.equal((await call(GUEST, 'GET', '/api/library/movies', cookie)).status, 200);
});

test('the guest address refuses the owner', async () => {
  const r = await call(GUEST, 'POST', '/api/login', null, { name: '', password: OWNER_PW });
  assert.ok([401, 403].includes(r.status), `owner sign-in on the guest address -> ${r.status}`);
  // Nor does an owner's cookie from the main address open anything there
  const cookie = await signIn(PORT, '', OWNER_PW);
  for (const p of ['/api/downloads', '/api/shares', '/api/library/movies']) assert.equal((await call(GUEST, 'GET', p, cookie)).status, 403, p);
});

test('the owner still reaches everything on the main address', async () => {
  const cookie = await signIn(PORT, '', OWNER_PW);
  for (const p of ['/api/downloads', '/api/indexers', '/api/shares', '/api/setup', '/api/services']) assert.equal((await call(PORT, 'GET', p, cookie)).status, 200, p);
});

test('signed-out visitors get 401, not data', async () => {
  for (const p of ['/api/downloads', '/api/library/movies', '/api/shares']) assert.equal((await call(PORT, 'GET', p)).status, 401, p);
});

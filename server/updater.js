// In-app updates. GitHub Actions publishes a finished build with every push; this downloads it,
// checks its SHA-256, test-starts it on a spare port, then hands over to the launcher.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, RESTART_CODE, newer, readState, versionOf, writeState } from './versions.js';

const exec = promisify(execFile);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = process.env.UPDATE_REPO || 'Ajayk909/Radiant-';
const BASE = `https://github.com/${REPO}/releases/latest/download`;
const SIX_HOURS = 6 * 60 * 60 * 1000;
export const VERSION = versionOf(ROOT);

const st = { phase: 'idle', error: null, latest: null, checkedAt: 0 };

export function status() {
  const s = readState();
  return {
    version: VERSION, repo: REPO, auto: !!s.auto, phase: st.phase, error: st.error || s.lastError || null,
    checkedAt: st.checkedAt || null,
    latest: st.latest?.version || null,
    notes: st.latest?.notes || [],
    available: !!st.latest && newer(st.latest.version, VERSION) && !(s.bad || []).includes(st.latest.version),
  };
}

export async function check(force = false) {
  if (!force && Date.now() - st.checkedAt < 5 * 60 * 1000) return status();
  try {
    const r = await fetch(`${BASE}/version.json`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (r.status === 404) throw new Error('No release has been published yet.');
    if (!r.ok) throw new Error(`GitHub answered ${r.status}.`);
    const v = await r.json();
    if (!/^\d+\.\d+\.\d+$/.test(v.version) || !/^[a-f0-9]{64}$/.test(v.sha256)) throw new Error('The release information is not valid.');
    st.latest = v; st.checkedAt = Date.now(); st.error = null;
  } catch (e) {
    st.error = `Couldn't check for updates. ${e.name === 'TimeoutError' || e.message === 'fetch failed' ? 'GitHub is not reachable.' : e.message}`;
  }
  return status();
}

export function setAuto(on) { writeState({ ...readState(), auto: !!on }); return status(); }

async function testStart(dir) {
  const port = 3999;
  const p = spawn(process.execPath, [path.join(dir, 'server', 'index.js')], { env: { ...process.env, PORT: String(port), UPDATE_TEST: '1' }, stdio: 'ignore' });
  let alive = true; p.on('exit', () => { alive = false; });
  try {
    for (let i = 0; i < 40 && alive; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error('The new version did not start in testing, so nothing was changed.');
  } finally { if (alive) p.kill('SIGKILL'); }
}

export async function apply() {
  if (!['idle', 'failed'].includes(st.phase)) return status();
  st.phase = 'checking'; st.error = null;
  await check(true);
  if (st.error || !status().available) { st.phase = st.error ? 'failed' : 'idle'; return status(); }
  install(st.latest).catch((e) => { st.phase = 'failed'; st.error = e.message; console.error('update failed:', e.message); });
  return status();
}

async function install(v) {
  const versions = path.join(DATA_DIR, 'versions');
  const staging = path.join(DATA_DIR, 'staging');
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true }); fs.mkdirSync(versions, { recursive: true });
  try {
    st.phase = 'downloading';
    // Pinned to the exact version that was checked, so a release landing mid-update can't mix files.
    const r = await fetch(`https://github.com/${REPO}/releases/download/v${v.version}/radiant.tar.gz`, { signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`The download failed (${r.status}).`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (crypto.createHash('sha256').update(buf).digest('hex') !== v.sha256) throw new Error('The download was damaged, so it was discarded.');
    st.phase = 'unpacking';
    const file = path.join(staging, 'radiant.tar.gz');
    fs.writeFileSync(file, buf);
    const { stdout } = await exec('tar', ['-tzf', file], { maxBuffer: 1 << 26 });
    if (stdout.split('\n').some((n) => n.startsWith('/') || n.split('/').includes('..'))) throw new Error('The download contains unexpected paths.');
    const app = path.join(staging, 'app'); fs.mkdirSync(app);
    await exec('tar', ['-xzf', file, '-C', app]);
    if (versionOf(app) !== v.version) throw new Error('The download is not the expected version.');
    st.phase = 'testing';
    await testStart(app);
    const target = path.join(versions, v.version);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(app, target);
    writeState({ ...readState(), lastError: null });
    // Keep the version now running (to roll back to) and the new one.
    for (const old of fs.readdirSync(versions)) if (![VERSION, v.version].includes(old)) fs.rmSync(path.join(versions, old), { recursive: true, force: true });
    st.phase = 'restarting';
    setTimeout(() => process.exit(RESTART_CODE), 1500);
  } finally { fs.rmSync(staging, { recursive: true, force: true }); }
}

export function schedule() {
  if (process.env.UPDATE_TEST) return;
  const tick = async () => { await check(true); const s = status(); if (s.auto && s.available) await apply(); };
  setTimeout(tick, 20000).unref();
  setInterval(tick, SIX_HOURS).unref();
}

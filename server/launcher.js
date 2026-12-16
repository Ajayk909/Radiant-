// Starts Radiant and makes "Update" possible without giving the app access to Docker.
// The image ships one version; downloaded updates live in DATA_DIR/versions/<version>.
// The launcher runs the newest one that works. If a new version doesn't come up healthy,
// it is marked bad and the previous one is started again.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newer, readState, writeState, versionOf, DATA_DIR, RESTART_CODE } from './versions.js';

const IMAGE_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const log = (m) => console.log(`[launcher] ${m}`);
let child = null;
let stopping = false;

function pick() {
  const { bad = [] } = readState();
  const found = [{ root: IMAGE_ROOT, version: versionOf(IMAGE_ROOT), image: true }];
  const dir = path.join(DATA_DIR, 'versions');
  for (const v of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const root = path.join(dir, v);
    if (/^\d+\.\d+\.\d+$/.test(v) && !bad.includes(v) && fs.existsSync(path.join(root, 'server', 'index.js'))) found.push({ root, version: v });
  }
  return found.sort((a, b) => (newer(a.version, b.version) ? -1 : newer(b.version, a.version) ? 1 : 0))[0];
}

async function healthy(isAlive) {
  for (let i = 0; i < 50 && isAlive(); i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1000) })).ok) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function run() {
  while (!stopping) {
    const v = pick();
    log(`starting ${v.version}${v.image ? ' (from the image)' : ''}`);
    let alive = true;
    child = spawn(process.execPath, [path.join(v.root, 'server', 'index.js')], { stdio: 'inherit', env: process.env });
    const exited = new Promise((r) => child.on('exit', (code) => { alive = false; r(code); }));
    if (!(await healthy(() => alive)) && !stopping) {
      if (alive) child.kill('SIGKILL');
      await exited;
      if (v.image) { log('the built-in version did not start'); process.exit(1); }
      const s = readState();
      writeState({ ...s, bad: [...new Set([...(s.bad || []), v.version])], lastError: `Version ${v.version} didn't start, so Radiant went back to the previous one.` });
      log(`${v.version} did not start; rolling back`);
      continue;
    }
    const code = await exited;
    if (code !== RESTART_CODE) process.exit(stopping ? 0 : code ?? 1);
  }
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { stopping = true; child?.kill(sig); setTimeout(() => process.exit(0), 5000).unref(); });
run();

// First-run setup. Radiant remembers which step you're on; the setup helper container does the jobs Radiant can't do from
// inside its own container (writing .env, the VPN settings, switching apps on and off, wiring the apps together).
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA, 'setup.json');
const env = (k, d = '') => (process.env[k] ?? d).trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
export const STEPS = ['welcome', 'network', 'storage', 'vpn', 'accounts', 'wiring', 'indexers', 'extras', 'done'];
const OPTIONAL = ['shoko', 'romm', 'beets', 'scrutiny', 'authelia', 'wizarr', 'gamevault'];

// Demo mode: a believable machine and a wiring run that ticks along by itself
const DEMO_WIRE = [['apps', 'Wait for the apps to start'], ['qbit', 'qBittorrent: sign-in, folders and categories'], ['arr', 'Radarr, Sonarr, Lidarr, Prowlarr: sign-in and library folders'],
  ['clients', 'Connect them to qBittorrent'], ['prowlarr', 'Prowlarr: FlareSolverr and the apps it feeds'], ['jellyfin', 'Jellyfin: your account, libraries and a key for Radiant'],
  ['plex', 'Plex: libraries'], ['seerr', 'Seerr: sign-in through Jellyfin, Radarr and Sonarr'], ['bazarr', 'Bazarr: subtitles for movies and shows'],
  ['helpers', 'Unpackerr and Cleanuparr'], ['ntfy', 'Phone notifications'], ['radiant', 'Radiant: save the keys and restart']];

export default function setupKit({ cfg, ix, notify, mock = false }) {
  const H = { url: env('HELPER_URL', 'http://stack-helper:8099').replace(/\/$/, ''), key: env('HELPER_KEY') };
  let st = null, demo = { optional: { shoko: false, romm: true, beets: true, scrutiny: true, authelia: false, wizarr: true, gamevault: false }, wireAt: null, vpn: false };
  const load = async () => (st ??= await fs.readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ done: false, step: 'welcome', skipped: [], warnings: [] })));
  const save = () => fs.writeFile(FILE, JSON.stringify(st, null, 1)).catch(() => {});
  const advance = (from) => { const i = STEPS.indexOf(from); if (STEPS.indexOf(st.step) <= i) st.step = STEPS[Math.min(i + 1, STEPS.length - 1)]; };

  async function helper(method, p, body) {
    if (mock) return demoHelper(method, p, body);
    if (!H.key) throw fail(503, 'The setup helper isn\u2019t connected (HELPER_KEY is missing). Run the installer again, or follow "Setup helper" in CONTRIBUTOR-SETUP.md.');
    const r = await fetch(H.url + p, { method, headers: { 'X-Helper-Key': H.key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(p === '/vpn' || p === '/optional' || p === '/plex-claim' ? 600000 : 30000) })
      .catch(() => { throw fail(503, 'The setup helper isn\u2019t running. Start it with "docker compose up -d stack-helper", then try again.'); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(r.status === 403 ? 503 : r.status, j.error || `The setup helper answered ${r.status}.`);
    return j;
  }

  function demoHelper(method, p, body) {
    if (p === '/status') return { mode: 'portable', project: 'radiant-stack', lanIp: '192.168.1.20', tz: 'Europe/London', mediaRoot: 'E:/Media', free: 1.32e12, total: 1.82e12, folders: true, ports: {}, optional: demo.optional, vpn: { configured: demo.vpn, on: demo.vpn }, plexClaimed: false };
    if (p === '/wire' && method === 'POST') { demo.wireAt = Date.now(); return demoWire(); }
    if (p === '/wire') return demoWire();
    if (p === '/optional') { for (const x of body.on || []) demo.optional[x] = true; for (const x of body.off || []) demo.optional[x] = false; return { ok: true, optional: demo.optional }; }
    if (p === '/vpn') return body.test ? { ok: true, vpnIp: '185.213.154.71', homeIp: '86.12.40.9' } : ((demo.vpn = true), { ok: true });
    return { ok: true };
  }
  function demoWire() {
    if (!demo.wireAt) return { running: false, finished: false, steps: DEMO_WIRE.map(([id, label]) => ({ id, label, state: 'waiting', note: '' })) };
    const n = Math.floor((Date.now() - demo.wireAt) / 900);
    const steps = DEMO_WIRE.map(([id, label], i) => ({ id, label, note: i < n ? (id === 'plex' ? 'Plex isn\u2019t signed in. Add a claim code in the Accounts step to use Plex.' : '') : i === n ? 'Working' : '', state: i < n ? (id === 'plex' ? 'skipped' : 'done') : i === n ? 'running' : 'waiting' }));
    return { running: n < DEMO_WIRE.length, finished: n >= DEMO_WIRE.length, steps };
  }

  async function pending() { await load(); return !st.done && env('RADIANT_FIRST_RUN') === '1'; }

  async function state() {
    await load();
    const [facts, wiring] = await Promise.all([helper('GET', '/status').catch((e) => ({ error: e.message })), helper('GET', '/wire').catch(() => null)]);
    return {
      steps: STEPS, step: st.step, done: !!st.done, skipped: st.skipped, warnings: st.warnings || [], facts, wiring,
      tailscale: cfg.tailscale || null, guestPort: cfg.guestPort, admin: cfg.adminName, optional: OPTIONAL,
    };
  }

  async function run(step, body) {
    await load();
    switch (step) {
      case 'goto':
        if (!STEPS.includes(body.step)) throw fail(400, 'Unknown step.');
        st.step = body.step; break;
      case 'skip':
        if (!STEPS.includes(body.step)) throw fail(400, 'Unknown step.');
        if (!st.skipped.includes(body.step)) st.skipped.push(body.step);
        if (body.step === 'vpn' && !st.warnings.includes('vpn')) st.warnings.push('vpn');
        advance(body.step); break;
      case 'welcome': advance('welcome'); break;
      case 'network': {
        const vals = {};
        if (body.lanIp) vals.LAN_IP = String(body.lanIp).trim();
        if (body.tailscaleHost != null) vals.TAILSCALE_HOST = String(body.tailscaleHost).trim().toLowerCase();
        if (vals.TAILSCALE_HOST && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/.test(vals.TAILSCALE_HOST)) throw fail(400, 'A Tailscale name ends in .ts.net, such as my-pc.tail1234.ts.net.');
        if (Object.keys(vals).length) await helper('POST', '/env', vals);
        advance('network'); break;
      }
      case 'storage': await helper('POST', '/folders', {}); advance('storage'); break;
      case 'vpn': {
        if (body.test) return helper('POST', '/vpn', { test: true });
        // The key goes straight to the helper, which writes it to the VPN settings file. Radiant never stores or shows it.
        const r = await helper('POST', '/vpn', { provider: body.provider, privateKey: body.privateKey, addresses: body.addresses, countries: body.countries });
        st.warnings = (st.warnings || []).filter((w) => w !== 'vpn'); st.skipped = st.skipped.filter((s) => s !== 'vpn');
        await save();
        return { ok: r.ok };
      }
      case 'vpn-next': advance('vpn'); break;
      case 'plex': return helper('POST', '/plex-claim', { claim: body.claim });
      case 'accounts': advance('accounts'); break;
      case 'wiring':
        if (body.next) { advance('wiring'); break; }
        return helper('POST', '/wire', { again: !!body.again });
      case 'indexers':
        if (body.next) { advance('indexers'); break; }
        return mock ? { ok: true } : ix.start();
      case 'extras': {
        const on = (body.on || []).filter((x) => OPTIONAL.includes(x)), off = (body.off || []).filter((x) => OPTIONAL.includes(x));
        const r = on.length || off.length ? await helper('POST', '/optional', { on, off }) : { ok: true };
        advance('extras'); await save();
        return { ...r, step: st.step };
      }
      case 'done':
        st.done = true; st.step = 'done'; st.at = Date.now();
        if (!mock) notify?.({ title: 'Radiant is set up', message: 'Everything is connected. Find something to watch.', tags: ['sparkles'], kind: 'safety' });
        break;
      default: throw fail(404, 'Unknown setup step.');
    }
    await save();
    return state();
  }

  // While someone watches the wiring, pass its checklist along every second and a half
  const listeners = new Set();
  let timer = null;
  const tick = async () => {
    const v = await helper('GET', '/wire').catch((e) => ({ error: e.message }));
    for (const fn of listeners) fn({ type: 'wiring', ...v });
  };
  function subscribe(fn) {
    listeners.add(fn); tick();
    timer ??= setInterval(tick, 1500);
    return () => { listeners.delete(fn); if (!listeners.size) { clearInterval(timer); timer = null; } };
  }

  return { pending, state, run, subscribe };
}

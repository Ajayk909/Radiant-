import { useEffect, useState } from 'react';
import { ArrowRight, Bell, CaretLeft, Check, CheckCircle, CircleNotch, DeviceMobile, Globe, HardDrives, Key, Lock, MagnifyingGlass, Plugs, ShieldCheck, ShieldWarning, Sparkle, ToggleRight, UserCircle, WarningCircle, XCircle, MinusCircle } from '@phosphor-icons/react';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { useData, load } from '../lib/data.js';
import { Logo } from './Brand.jsx';
import Lottie from './Lottie.jsx';
import { Finder, useFinder } from './Indexers.jsx';

const NAMES = { welcome: ['Welcome', Sparkle], network: ['Network', Globe], storage: ['Storage', HardDrives], vpn: ['VPN', ShieldCheck], accounts: ['Accounts', UserCircle],
  wiring: ['Connect apps', Plugs], indexers: ['Indexers', MagnifyingGlass], extras: ['Optional apps', ToggleRight], done: ['Done', Check] };
const EXTRAS = [
  ['wizarr', 'Wizarr', 'Share watch-only invites for Plex and Jellyfin. Needed for Share library.'],
  ['scrutiny', 'Scrutiny', 'Disk health and temperature, with a phone alert when a disk struggles.'],
  ['beets', 'Beets', 'Tags and files music you download from Radiant’s Music search.'],
  ['romm', 'RomM', 'A game library for your ROMs, with covers and play in the browser.'],
  ['shoko', 'Shoko', 'Recognises anime episodes for Plex and Jellyfin. Needs a free AniDB account.'],
  ['gamevault', 'GameVault', 'A library for PC games, with its own Windows app.'],
  ['authelia', 'Authelia', 'A password and a code before admin apps open from other devices.'],
];
const PROVIDERS = ['mullvad', 'protonvpn', 'airvpn', 'ivpn', 'nordvpn', 'surfshark', 'windscribe', 'private internet access', 'custom'];

// Plain-language failure with a way forward
function Oops({ msg, retry }) {
  if (!msg) return null;
  return <div className="note err setup-err" role="alert"><WarningCircle size={22} weight="fill" /><span>{msg}</span>{retry && <button className="btn tile small" onClick={retry}>Try again</button>}</div>;
}
function useStep(run) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null);
  const go = async (...a) => { setBusy(true); setErr(null); try { return await run(...a); } catch (e) { setErr(e.message); return null; } finally { setBusy(false); } };
  return [go, busy, err, setErr];
}
const Foot = ({ back, children }) => <footer className="setup-foot">{back && <button className="btn quiet" onClick={back}><CaretLeft size={15} weight="bold" />Back</button>}<span className="grow" />{children}</footer>;

function Welcome({ s, next, skipAll }) {
  return (
    <div className="setup-welcome">
      <Logo size={120} />
      <h2>Let&rsquo;s set up your media stack</h2>
      <p className="lede">About ten minutes. Radiant connects Radarr, Sonarr, qBittorrent, Jellyfin and the rest for you, picks good indexers, and asks only for what it can&rsquo;t work out by itself.</p>
      <ul className="setup-list">
        <li><Check size={18} weight="bold" />You can stop at any point and carry on later from Settings.</li>
        <li><Check size={18} weight="bold" />Every step can be skipped and done again.</li>
        <li><Check size={18} weight="bold" />Passwords and keys stay on this computer.</li>
      </ul>
      <Foot><button className="btn quiet" onClick={skipAll}>Skip setup</button><button className="btn lit" onClick={next} data-autofocus>Start<ArrowRight size={18} weight="bold" /></button></Foot>
      {s.facts?.error && <Oops msg={s.facts.error} />}
    </div>
  );
}

function Network({ s, save, back }) {
  const f = s.facts || {};
  const [ip, setIp] = useState(f.lanIp || ''), [ts, setTs] = useState(!!s.tailscale), [host, setHost] = useState(s.tailscale || '');
  const [go, busy, err] = useStep(() => save('network', { lanIp: ip.trim(), tailscaleHost: ts ? host.trim() : '' }));
  const ports = [['Radiant', 3000], ['Guest view', s.guestPort || 3001], ['Jellyfin', 8096], ['Plex', 32400], ['Seerr', 5055], ['Notifications', 8090]];
  return (
    <>
      <h2>How your devices reach this computer</h2>
      <p className="lede">Phones and TVs on your Wi-Fi use this computer&rsquo;s local address. The installer found one; change it if it&rsquo;s wrong.</p>
      <label className="field-l" htmlFor="ip">Local address</label>
      <input id="ip" className="setup-in mono" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.20" inputMode="decimal" />
      <small className="soft">Windows: Settings, Network, your Wi-Fi or Ethernet, IPv4 address.</small>
      <div className="setup-opt">
        <label className="tick"><input type="checkbox" checked={ts} onChange={(e) => setTs(e.target.checked)} /><span>I use Tailscale to reach it from anywhere <small className="soft">(optional)</small></span></label>
        {ts && <><input className="setup-in mono" value={host} onChange={(e) => setHost(e.target.value)} placeholder="my-pc.tail1234.ts.net" aria-label="Tailscale name" /><small className="soft">The machine&rsquo;s name in Tailscale, with MagicDNS. Links in Radiant then use it.</small></>}
      </div>
      <h3 className="sub">Ports in use</h3>
      <ul className="ports">{ports.map(([l, p]) => <li key={l}><span>{l}</span><code>{p}</code></li>)}</ul>
      <Oops msg={err} retry={go} />
      <Foot back={back}><button className="btn lit" disabled={busy || !ip.trim()} onClick={go}>{busy ? 'Saving' : 'Continue'}<ArrowRight size={18} weight="bold" /></button></Foot>
    </>
  );
}

function Storage({ s, save, back }) {
  const f = s.facts || {}, used = f.total ? 1 - f.free / f.total : 0;
  const [go, busy, err] = useStep(() => save('storage'));
  return (
    <>
      <h2>Where your media lives</h2>
      <p className="lede">Downloads and your library share one folder, so finished downloads move into the library instantly instead of being copied.</p>
      <div className="setup-store glass-in">
        <HardDrives size={40} weight="duotone" />
        <div><b className="mono">{f.mediaRoot || 'Your media folder'}</b><small className="soft">{f.free != null ? `${fmtBytes(f.free)} free of ${fmtBytes(f.total)}` : 'Checking space'}</small>
          {f.total && <div className="line" role="img" aria-label={`${Math.round(used * 100)}% used`}><i style={{ transform: `scaleX(${used})` }} /></div>}</div>
      </div>
      {f.free != null && f.free < 100e9 && <div className="tip"><ShieldWarning size={22} weight="duotone" />Less than 100 GB free. A season of a show is often 20 to 40 GB; consider a bigger drive.</div>}
      <ul className="tree mono">
        <li>torrents<span className="soft"> (downloads in progress)</span></li>
        <li>media/movies · media/tv · media/anime · media/music</li>
        <li>media/games/roms<span className="soft"> (one folder per system)</span></li>
      </ul>
      <p className="soft">To use another drive, run the installer again and choose it. Moving files later is safe while everything is stopped.</p>
      <Oops msg={err} retry={go} />
      <Foot back={back}><button className="btn lit" disabled={busy} onClick={go}>{busy ? 'Creating folders' : f.folders ? 'Looks good' : 'Create the folders'}<ArrowRight size={18} weight="bold" /></button></Foot>
    </>
  );
}

function Vpn({ s, save, back, skip }) {
  const f = s.facts || {}, [prov, setProv] = useState('mullvad'), [key, setKey] = useState(''), [addr, setAddr] = useState(''), [ctry, setCtry] = useState('');
  const [saved, setSaved] = useState(!!f.vpn?.configured), [test, setTest] = useState(null);
  const [go, busy, err] = useStep(async () => { await api('/setup/vpn', { method: 'POST', body: { provider: prov, privateKey: key.trim(), addresses: addr.trim(), countries: ctry.trim() } }); setKey(''); setSaved(true); return true; });
  const [check, checking, checkErr] = useStep(async () => { const r = await api('/setup/vpn', { method: 'POST', body: { test: true } }); setTest(r); return r; });
  return (
    <>
      <h2>Keep downloads private with a VPN</h2>
      <p className="lede">qBittorrent&rsquo;s traffic goes through your VPN, so your internet provider can&rsquo;t see what it downloads. Everything else keeps your normal connection.</p>
      {saved ? (
        <div className="vpn-done">
          <p className="good-t"><CheckCircle size={20} weight="fill" />Your VPN settings are saved on this computer. The key isn&rsquo;t shown again.</p>
          {test ? <p className={test.ok ? 'good-t' : 'warn'}>{test.ok ? <>qBittorrent appears as <b className="mono">{test.vpnIp}</b>, not your home address.</> : test.error || 'qBittorrent still shows your home address. Check the provider and key.'}</p>
            : <button className="btn tile" disabled={checking} onClick={check}>{checking ? 'Checking qBittorrent’s address' : 'Check qBittorrent’s address'}</button>}
          <Oops msg={checkErr} retry={check} />
          <button className="link-btn" onClick={() => { setSaved(false); setTest(null); }}>Use a different key</button>
        </div>
      ) : (
        <form className="vpn-form" onSubmit={(e) => { e.preventDefault(); go(); }}>
          <label className="field-l" htmlFor="vp">Provider</label>
          <select id="vp" className="setup-in" value={prov} onChange={(e) => setProv(e.target.value)}>{PROVIDERS.map((p) => <option key={p} value={p}>{p === 'custom' ? 'Another provider (custom)' : p.replace(/\b\w/g, (c) => c.toUpperCase())}</option>)}</select>
          <label className="field-l" htmlFor="vk">WireGuard private key</label>
          <input id="vk" className="setup-in mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck="false" placeholder="44 characters, ends in =" />
          <small className="soft"><Lock size={13} weight="fill" /> Saved straight into the VPN settings on this computer and never shown again, here or anywhere else.</small>
          <div className="two">
            <span><label className="field-l" htmlFor="va">Address <small className="soft">(from the same file)</small></label><input id="va" className="setup-in mono" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="10.64.0.2/32" /></span>
            <span><label className="field-l" htmlFor="vc">Country <small className="soft">(optional)</small></label><input id="vc" className="setup-in" value={ctry} onChange={(e) => setCtry(e.target.value)} placeholder="Netherlands" /></span>
          </div>
          <p className="soft">Your provider&rsquo;s website makes a WireGuard file for you. The private key and address are in it.</p>
          <Oops msg={err} retry={go} />
        </form>
      )}
      <Foot back={back}>
        {!saved && <button className="btn quiet" onClick={skip}>Skip for now</button>}
        {saved ? <button className="btn lit" onClick={() => save('vpn-next')}>Continue<ArrowRight size={18} weight="bold" /></button>
          : <button className="btn lit" disabled={busy || key.trim().length < 40} onClick={go}>{busy ? 'Starting the VPN' : 'Save and start'}<ArrowRight size={18} weight="bold" /></button>}
      </Foot>
      {!saved && <p className="setup-warn"><ShieldWarning size={18} weight="duotone" />Without a VPN, downloads still work, but your provider can see them. Radiant reminds you before each download until it&rsquo;s on.</p>}
    </>
  );
}

function Accounts({ s, save, back }) {
  const f = s.facts || {}, [claim, setClaim] = useState(''), [claimed, setClaimed] = useState(!!f.plexClaimed);
  const [go, busy, err] = useStep(async () => { await api('/setup/plex', { method: 'POST', body: { claim: claim.trim() } }); setClaim(''); setClaimed(true); });
  return (
    <>
      <h2>Your accounts</h2>
      <p className="lede">Jellyfin, Radarr, Sonarr, Lidarr, Prowlarr, qBittorrent and Seerr all use the admin name and password you chose in the installer: <b>{s.admin}</b>.</p>
      <div className="acct glass-in">
        <span className="node-face"><UserCircle size={28} weight="duotone" /></span>
        <div><b>Jellyfin</b><small className="soft">Your admin account is made in the next step. Nothing to do here.</small></div>
        <CheckCircle size={22} weight="fill" className="good-t" />
      </div>
      <div className="acct glass-in">
        <span className="node-face"><Key size={28} weight="duotone" /></span>
        <div>
          <b>Plex <small className="soft">(optional)</small></b>
          {claimed ? <small className="good-t">Signed in to your Plex account.</small> : (
            <>
              <small className="soft">Open <a className="link" href="https://www.plex.tv/claim/" target="_blank" rel="noreferrer">plex.tv/claim</a>, sign in, and paste the code here within four minutes.</small>
              <span className="inline-in"><input className="setup-in mono" value={claim} onChange={(e) => setClaim(e.target.value)} placeholder="claim-xxxxxxxxxxxxxxxxxxxx" aria-label="Plex claim code" /><button className="btn tile" disabled={busy || !claim.trim().startsWith('claim-')} onClick={go}>{busy ? 'Connecting' : 'Connect'}</button></span>
            </>
          )}
        </div>
      </div>
      <Oops msg={err} retry={go} />
      <Foot back={back}><button className="btn lit" onClick={() => save('accounts')}>{claimed ? 'Continue' : 'Continue without Plex'}<ArrowRight size={18} weight="bold" /></button></Foot>
    </>
  );
}

const MARK = { done: [CheckCircle, 'good-t'], running: [CircleNotch, 'spin acc-t'], failed: [XCircle, 'warn'], skipped: [MinusCircle, 'soft'], waiting: [CircleNotch, 'soft idle'] };
function Wiring({ save, back }) {
  const [v, setV] = useState(null), [err, setErr] = useState(null);
  useEffect(() => {
    const es = new EventSource('/api/setup/progress');
    es.onmessage = (m) => { try { const ev = JSON.parse(m.data); if (ev.error) setErr(ev.error); else { setErr(null); setV(ev); } } catch { /* ignore */ } };
    return () => es.close();
  }, []);
  const start = async (again) => { setErr(null); try { setV(await api('/setup/wiring', { method: 'POST', body: { again } })); } catch (e) { setErr(e.message); } };
  const steps = v?.steps || [], failed = steps.filter((x) => x.state === 'failed'), done = steps.filter((x) => x.state === 'done' || x.state === 'skipped').length;
  const started = steps.some((x) => x.state !== 'waiting') || v?.running;
  return (
    <>
      <h2>Connecting your apps</h2>
      <p className="lede">Each app gets the others&rsquo; addresses and keys, your library folders, and your admin account. Safe to run again: it only adds what&rsquo;s missing.</p>
      {!started ? (
        <div className="wire-start"><Lottie name="loader" size={120} /><button className="btn lit" onClick={() => start(false)} data-autofocus><Plugs size={19} />Connect everything</button></div>
      ) : (
        <>
          <div className="wire-bar" role="progressbar" aria-label="Connecting apps" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}><i style={{ transform: `scaleX(${steps.length ? done / steps.length : 0})` }} /></div>
          <ol className="checklist">{steps.map((x) => { const [I, c] = MARK[x.state] || MARK.waiting; return (
            <li key={x.id} className={x.state}><I size={22} weight={x.state === 'running' || x.state === 'waiting' ? 'bold' : 'fill'} className={c} /><span><b>{x.label}</b>{x.note && <small className={x.state === 'failed' ? 'warn' : 'soft'}>{x.note}</small>}</span></li>
          ); })}</ol>
        </>
      )}
      <Oops msg={err} retry={() => start(false)} />
      {failed.length > 0 && !v?.running && <div className="note err setup-err" role="alert"><WarningCircle size={22} weight="fill" /><span>{failed.length === 1 ? 'One step' : `${failed.length} steps`} didn&rsquo;t finish. The reason is under {failed.length === 1 ? 'it' : 'each'}; fix that, then try again.</span><button className="btn tile small" onClick={() => start(true)}>Try again</button></div>}
      {v?.finished && steps.some((x) => x.id === 'radiant' && x.state === 'done') && <p className="tip"><Sparkle size={20} weight="duotone" />Radiant restarts to load the new keys. If this page goes blank for a moment, it comes back by itself.</p>}
      <Foot back={back}>
        {!v?.finished && <button className="btn quiet" onClick={() => save('skip', { step: 'wiring' })}>Skip</button>}
        <button className="btn lit" disabled={v?.running} onClick={() => save('wiring', { next: true })}>Continue<ArrowRight size={18} weight="bold" /></button>
      </Foot>
    </>
  );
}

function Indexers({ save, back }) {
  const [st, reset] = useFinder(), [err, setErr] = useState(null), { data } = useData('/indexers', { maxAge: 5000 });
  const go = async () => { setErr(null); reset(); try { await api('/setup/indexers', { method: 'POST', body: {} }); } catch (e) { setErr(e.message); } };
  const have = data?.active?.filter((x) => x.enabled).length || 0;
  return (
    <>
      <h2>Find good indexers</h2>
      <p className="lede">Indexers are the sites your apps search. Radiant tries every public one, times real searches, and keeps the best few for movies, shows, music, anime and games. It takes about five minutes.</p>
      {st.running || st.order.length ? <Finder st={st} /> : (
        <div className="wire-start">{have ? <p className="good-t"><CheckCircle size={20} weight="fill" />{have} indexers already working.</p> : null}<button className="btn lit" onClick={go}><MagnifyingGlass size={19} />{have ? 'Find again' : 'Find the best indexers'}</button></div>
      )}
      {st.done && <p className="good-t"><CheckCircle size={20} weight="fill" />Done. You can change them any time in Settings, Indexers.</p>}
      <Oops msg={err || st.error} retry={go} />
      <Foot back={back}><button className="btn quiet" onClick={() => save('skip', { step: 'indexers' })}>Skip</button><button className="btn lit" disabled={st.running} onClick={() => { load('/indexers').catch(() => {}); save('indexers', { next: true }); }}>{st.running ? 'Finding' : 'Continue'}<ArrowRight size={18} weight="bold" /></button></Foot>
    </>
  );
}

function Extras({ s, save, back }) {
  const now = s.facts?.optional || {}, [want, setWant] = useState(() => ({ ...now }));
  const [go, busy, err] = useStep(() => save('extras', { on: Object.keys(want).filter((k) => want[k] && !now[k]), off: Object.keys(want).filter((k) => !want[k] && now[k]) }));
  return (
    <>
      <h2>Optional apps</h2>
      <p className="lede">Switch on what you&rsquo;ll use. Each one can be turned on or off again here later.</p>
      <ul className="extras">{EXTRAS.map(([k, l, d]) => (
        <li key={k}><button className={`switch ${want[k] ? 'on' : ''}`} role="switch" aria-checked={!!want[k]} onClick={() => setWant({ ...want, [k]: !want[k] })}><span><b>{l}</b><small>{d}</small></span><i /></button></li>
      ))}</ul>
      <Oops msg={err} retry={go} />
      <Foot back={back}><button className="btn lit" disabled={busy} onClick={go}>{busy ? 'Starting the apps you chose' : 'Continue'}<ArrowRight size={18} weight="bold" /></button></Foot>
    </>
  );
}

function Done({ s, finish }) {
  const { data: n } = useData('/notifications', { maxAge: 30000 });
  const vpnOff = s.warnings?.includes('vpn');
  return (
    <div className="setup-welcome">
      <Lottie name="success" size={140} loop={false} />
      <h2>You&rsquo;re all set</h2>
      <p className="lede">Search for something to watch, or request it, and it arrives by itself.</p>
      {vpnOff && <p className="setup-warn"><ShieldWarning size={18} weight="duotone" />The VPN is off. You can turn it on any time from Settings, Run setup again.</p>}
      <div className="done-cards">
        <div className="glass-in"><Bell size={26} weight="duotone" /><b>Alerts on your phone</b><small className="soft">Install the ntfy app and subscribe to {n?.topic ? <code>{n.topic}</code> : 'the address in Settings, Notifications'}.</small></div>
        <div className="glass-in"><DeviceMobile size={26} weight="duotone" /><b>Radiant as an app</b><small className="soft">In your phone&rsquo;s browser, Share, then Add to Home Screen. On a PC, the install icon in the address bar.</small></div>
      </div>
      <Foot><button className="btn lit" onClick={finish} data-autofocus>Open Radiant<ArrowRight size={18} weight="bold" /></button></Foot>
    </div>
  );
}

// The first-run setup: shown once on a new install, and from Settings any time after. Resumes where you left off.
export default function Setup({ step: want }) {
  const { say } = useApp(), [s, setS] = useState(null), [err, setErr] = useState(null);
  const refresh = () => api('/setup').then((x) => { setS(x); setErr(null); }).catch((e) => setErr(e.message));
  useEffect(() => { refresh(); }, []);
  const cur = s ? (s.steps.includes(want) ? want : s.step) : null;
  const goTo = (step) => { location.hash = `#/setup/${step}`; };
  const save = async (step, body = {}) => {
    const r = await api(`/setup/${step}`, { method: 'POST', body });
    if (r?.steps) { setS(r); goTo(r.step); } else await refresh();
    return r;
  };
  const back = () => { const i = s.steps.indexOf(cur); if (i > 0) goTo(s.steps[i - 1]); };
  const finish = async () => { try { await api('/setup/done', { method: 'POST', body: {} }); } catch (e) { say('err', e.message); } location.hash = '#/'; };
  const skipAll = async () => { await finish(); say('ok', 'Setup skipped. Run it any time from Settings, Account and apps.'); };
  if (err && !s) return <div className="page setup"><Oops msg={err} retry={refresh} /></div>;
  if (!s) return <div className="page setup"><div className="setup-card glass bone" /></div>;
  const at = s.steps.indexOf(cur), P = { s, save, back, next: () => save('welcome'), skip: () => save('skip', { step: cur }), skipAll, finish };
  const View = { welcome: Welcome, network: Network, storage: Storage, vpn: Vpn, accounts: Accounts, wiring: Wiring, indexers: Indexers, extras: Extras, done: Done }[cur];
  return (
    <div className="page setup">
      <header className="setup-head"><h1>Setup</h1><span className="soft">Step {at + 1} of {s.steps.length}</span>{s.done && <a className="btn quiet small" href="#/settings/account">Close</a>}</header>
      <ol className="setup-rail" aria-label="Setup steps">{s.steps.map((k, i) => {
        const [l, I] = NAMES[k], skipped = s.skipped.includes(k), past = i < s.steps.indexOf(s.step) || s.done;
        return (
          <li key={k} className={`${k === cur ? 'now' : ''} ${past ? 'past' : ''} ${skipped ? 'skipped' : ''}`}>
            <button onClick={() => goTo(k)} aria-current={k === cur ? 'step' : undefined} disabled={!past && k !== cur && i > s.steps.indexOf(s.step)}>
              <span className="sdot">{past && !skipped ? <Check size={13} weight="bold" /> : <I size={15} weight="bold" />}</span><span className="rail-l">{l}{skipped && <small> skipped</small>}</span>
            </button>
          </li>
        );
      })}</ol>
      <section key={cur} className="setup-card glass">
        {View ? <View {...P} /> : null}
      </section>
    </div>
  );
}

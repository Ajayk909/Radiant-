import { useState } from 'react';
import { ArrowsClockwise, ArrowSquareOut, Bell, Binoculars, Check, Copy, CircleHalf, DownloadSimple, HardDrives, House, Keyboard, Lightning, MoonStars, Palette, Play, PlayCircle, Question, ShareNetwork, SignOut, Sparkle, SpeakerHigh, SunHorizon, Trash, UserCircle, UsersThree, MonitorPlay } from '@phosphor-icons/react';
import { api, fmtBytes, tmdb } from '../api.js';
import { put, useData } from '../lib/data.js';
import { setPref, usePrefs } from '../lib/prefs.js';
import { forgetAll, pc, useRecent } from '../lib/play.js';
import { useApp } from '../App.jsx';
import { Logo } from './Brand.jsx';
import { HOME_ROWS } from './Home.jsx';
import { usePlayers } from './PlaySheet.jsx';
import { VISUALS } from './Visual.jsx';
import { SignInTv, GetTvApp } from './TvApp.jsx';

const Switch = ({ on, set, label, hint, disabled }) => (
  <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={!!on} disabled={disabled} onClick={() => set(!on)}><span><b>{label}</b>{hint && <small>{hint}</small>}</span><i /></button>
);
const Line = ({ label, hint, children }) => <div className="set-line"><span><b>{label}</b>{hint && <small>{hint}</small>}</span>{children}</div>;
const Seg = ({ label, v, set, opts }) => <div className="seg" role="group" aria-label={label}>{opts.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</div>;
const Pick = ({ label, v, set, opts, disabled }) => <label className="pick"><select aria-label={label} value={v} disabled={disabled} onChange={(e) => set(Number(e.target.value))}>{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>;
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440) === 1 ? '1 day' : `${Math.round(m / 1440)} days`} ago`; };

function Look() {
  const p = usePrefs();
  return (
    <>
      <h2>Look</h2>
      <div className="looks" role="group" aria-label="Look">
        {[['plum', 'Neon Plum', 'Glowing pink and violet, with a side panel'], ['noir', 'Noir', 'Cinematic indigo, big bold titles'], ['classic', 'Classic', 'The original Radiant, light or dark']].map(([k, l, h]) => (
          <button key={k} className={`look-card l-${k} ${p.look === k ? 'on' : ''}`} aria-pressed={p.look === k} onClick={() => setPref('look', k)}>
            <span className="look-art" aria-hidden="true"><i className="la-rail" /><i className="la-hero" /><i className="la-title" /><i className="la-btn" /><i className="la-strip" /></span>
            <b>{l}{p.look === k && <Check size={15} weight="bold" />}</b><small>{h}</small>
          </button>))}
      </div>
      {p.look === 'classic' && <>
      <div className="themes" role="group" aria-label="Theme">
        {[['blush', 'Blush', 'Light, pink and pearly', SunHorizon], ['night', 'Rosé night', 'Dark, for evenings', MoonStars], ['auto', 'Match Windows', 'Changes with your PC', CircleHalf]].map(([k, l, h, I]) => (
          <button key={k} className={`theme t-${k} ${p.theme === k ? 'on' : ''}`} aria-pressed={p.theme === k} onClick={() => setPref('theme', k)}>
            <span className="swatch"><i /><i /><i /></span><b><I size={17} weight="duotone" />{l}</b><small>{h}</small>
          </button>))}
      </div>
      <Line label="Colour" hint="Used for buttons, progress and what's selected.">
        <div className="dots" role="group" aria-label="Colour">{[['rose', 'Rose'], ['coral', 'Coral'], ['orchid', 'Orchid'], ['sky', 'Sky']].map(([k, l]) => <button key={k} className={`c-${k}`} aria-label={l} title={l} aria-pressed={p.accent === k} onClick={() => setPref('accent', k)}>{p.accent === k && <Check size={16} weight="bold" />}</button>)}</div>
      </Line>
      </>}
      <Line label="Glass" hint="Solid is the lightest on an older PC."><Seg label="Glass" v={p.glass} set={(v) => setPref('glass', v)} opts={[['clear', 'Clear'], ['soft', 'Soft'], ['solid', 'Solid']]} /></Line>
      <Line label="Poster size"><Seg label="Poster size" v={p.cards} set={(v) => setPref('cards', v)} opts={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} /></Line>
      <Switch on={p.calm} set={(v) => setPref('calm', v)} label="Calm mode" hint="Turns off animation and moving light." />
    </>
  );
}
function HomeRows() {
  const { hidden } = usePrefs(), recent = useRecent(), { say } = useApp();
  return (
    <>
      <h2>Home page</h2>
      <p className="soft">Choose what Home shows. A row with nothing in it stays hidden by itself.</p>
      {HOME_ROWS.map(([k, l]) => <Switch key={k} on={!hidden.includes(k)} set={(on) => setPref('hidden', on ? hidden.filter((x) => x !== k) : [...hidden, k])} label={l} />)}
      <Line label="Viewing history" hint={recent.length ? `${recent.length} title${recent.length > 1 ? 's' : ''} in Jump back in, kept only in this browser.` : 'Nothing played yet.'}><button className="btn tile small" disabled={!recent.length} onClick={() => { forgetAll(); say('ok', 'History cleared.'); }}>Clear</button></Line>
    </>
  );
}
function Playback() {
  const p = usePrefs(), players = usePlayers();
  return (
    <>
      <h2>Playback</h2>
      <p className="soft">Pick your usual player and Play opens it straight away. You can still choose another from the arrow next to Play.</p>
      <div className="players">
        <button className={`player ${!p.player ? 'usual' : ''}`} aria-pressed={!p.player} onClick={() => setPref('player', null)}><span className="face"><Question size={30} weight="duotone" /></span><b>Ask me</b><small>Every time</small>{!p.player && <Check size={15} weight="bold" />}</button>
        {players.map((x) => <button key={x.id} className={`player ${p.player === x.id ? 'usual' : ''}`} aria-pressed={p.player === x.id} onClick={() => setPref('player', x.id)}><span className="face">{x.face}</span><b>{x.name}</b><small>{x.hint}</small>{p.player === x.id && <Check size={15} weight="bold" />}</button>)}
      </div>
      {!pc && <p className="tip"><PlayCircle size={22} weight="duotone" />Open Radiant's Windows app to use VLC, mpv and the other players on your PC.</p>}
      <Line label="Music visual" hint="What moves with the beat in the audio player."><Seg label="Music visual" v={p.visual} set={(v) => setPref('visual', v)} opts={VISUALS} /></Line>
    </>
  );
}
const MB = 1048576, SPEED = [[0, 'No limit'], [MB / 2, '0.5 MB/s'], [MB, '1 MB/s'], [2 * MB, '2 MB/s'], [5 * MB, '5 MB/s'], [10 * MB, '10 MB/s'], [25 * MB, '25 MB/s'], [50 * MB, '50 MB/s']];
const fit = (opts, v) => (opts.some(([k]) => k === v) ? opts : [...opts, [v, `${fmtBytes(v)}/s`]].sort((a, b) => a[0] - b[0]));
function Down() {
  const { say } = useApp(), { data: ix } = useData('/indexers', { maxAge: 60000 }), { data: l, error } = useData('/limits'), { data: r, error: rErr } = useData('/remux'), { data: an } = useData('/autonext'), [busy, setBusy] = useState(false);
  const set = async (path, body) => { setBusy(true); try { put(path, await api(path, { method: 'POST', body })); } catch (e) { say('err', e.message); } setBusy(false); };
  return (
    <>
      <h2>Downloads</h2>
      <Line label="Indexers" hint={ix ? `${ix.active.filter((x) => x.enabled).length} sites searched for Movies, Music, Anime and Games. Let Radiant find the best ones.` : 'The sites Radiant searches.'}><a className="btn tile small" href="#/indexers"><Binoculars size={16} />Manage</a></Line>
      {error && !l ? <div className="note">{error}</div> : !l ? <p className="soft">Asking qBittorrent</p> : (
        <>
          <Line label="Download speed" hint="Leave room for other things on your connection."><Pick label="Download speed" v={l.down} opts={fit(SPEED, l.down)} disabled={busy} set={(down) => set('/limits', { down })} /></Line>
          <Line label="Sharing speed" hint="How fast you send pieces to other people."><Pick label="Sharing speed" v={l.up} opts={fit(SPEED, l.up)} disabled={busy} set={(up) => set('/limits', { up })} /></Line>
          <Line label="Downloads at once" hint="The rest wait their turn."><Pick label="Downloads at once" v={l.active} opts={[...new Set([1, 2, 3, 4, 5, 8, 10, l.active])].sort((a, b) => a - b).map((n) => [n, n < 0 ? 'No limit' : String(n)])} disabled={busy} set={(active) => set('/limits', { active })} /></Line>
          <Switch on={l.seed} disabled={busy} set={(seed) => set('/limits', { seed })} label="Keep sharing after a download" hint="When off, sharing stops once you've given back as much as you took." />
        </>
      )}
      {an && <Switch on={an.on} disabled={busy} set={(on) => set('/autonext', { on })} label="Get the next episodes while I watch" hint={`Halfway through an episode, Sonarr fetches the next ${an.ahead || 2} if they're out and not on the PC. Skipped when the drive has under 10 GB free.`} />}
      {r && <Switch on={r.allowed} disabled={busy} set={(allowed) => set('/remux', { allowed })} label="Allow Remux files" hint="Full Blu-ray copies, often 40 to 80 GB each. Turn this off to save space." />}
      {rErr && !r && <div className="note">{rErr}</div>}
    </>
  );
}
function Storage() {
  const { remove } = useApp(), { data: s, error } = useData('/storage'), { data: m } = useData('/library/movies'), { data: t } = useData('/library/tv');
  const big = [...(m || []), ...(t || [])].filter((x) => x.size > 0).sort((a, b) => b.size - a.size).slice(0, 8);
  const used = s ? s.total - s.free : 0, other = s ? Math.max(0, used - s.movies - s.shows - s.audio) : 0;
  const parts = s ? [['Movies', s.movies, 'p1'], ['Shows', s.shows, 'p2'], ['Music and books', s.audio, 'p3'], ['Everything else', other, 'p4']] : [];
  return (
    <>
      <h2>Storage</h2>
      {error && !s ? <div className="note">{error}</div> : !s ? <p className="soft">Measuring</p> : (
        <div className="store">
          <p><b>{fmtBytes(s.free)} free</b> of {fmtBytes(s.total)}</p>
          <div className="store-bar" role="img" aria-label={`${Math.round((used / s.total) * 100)}% used`}>{parts.map(([l, v, c]) => v > 0 && <i key={l} className={c} style={{ flexGrow: v / s.total }} />)}<i style={{ flexGrow: s.free / s.total }} /></div>
          <ul>{parts.map(([l, v, c]) => <li key={l}><i className={c} />{l}<b>{fmtBytes(v)}</b></li>)}</ul>
        </div>
      )}
      {big.length > 0 && <><h3>Takes the most space</h3><ul className="big">{big.map((x) => <li key={`${x.type}${x.id}`}>{x.poster ? <img src={tmdb(x.poster, 'w92')} alt="" loading="lazy" /> : <span />}<div><b>{x.title}</b><small>{fmtBytes(x.size)}</small></div><button className="btn round small tile bin" onClick={() => remove(x)} aria-label={`Delete ${x.title}`} title="Delete from this PC"><Trash size={16} /></button></li>)}</ul></>}
    </>
  );
}
function Opening() {
  const p = usePrefs(), { replay } = useApp();
  return (
    <>
      <h2>Opening</h2>
      <Line label="Opening animation" hint="Full plays once each time you open Radiant, then the short one."><Seg label="Opening animation" v={p.opening} set={(v) => setPref('opening', v)} opts={[['full', 'Full'], ['short', 'Short'], ['off', 'Off']]} /></Line>
      <Switch on={p.sound} set={(v) => setPref('sound', v)} label="Opening sound" hint="Your browser may hold it back until you click something." />
      <button className="btn tile" onClick={replay}><Play size={16} weight="fill" />Play the opening</button>
    </>
  );
}
function Updates() {
  const { update: u, startUpdate, say } = useApp(), [busy, setBusy] = useState(false), ready = u?.available;
  const check = async () => { setBusy(true); try { put('/update', await api('/update?check=1')); } catch (e) { say('err', e.message); } setBusy(false); };
  const auto = async (on) => { try { put('/update', await api('/update/auto', { method: 'POST', body: { on } })); } catch (e) { say('err', e.message); } };
  return (
    <>
      <h2>Updates</h2>
      <div className="upd">
        <Logo size={96} />
        <div>
          <h3>{ready ? `Radiant ${u.latest} is ready` : u?.error ? 'Couldn’t check for updates' : 'Radiant is up to date'}</h3>
          <p className="soft">{u?.error && !ready ? u.error : `You have version ${u?.version || '...'}${u?.checkedAt ? `, checked ${ago(u.checkedAt)}` : ''}.`}</p>
          {ready && u.notes?.length > 0 && <ul>{u.notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}</ul>}
          {ready ? <button className="btn lit" onClick={startUpdate}>Update now</button> : <button className="btn tile" onClick={check} disabled={busy}><ArrowsClockwise size={18} className={busy ? 'turn' : ''} />{busy ? 'Checking' : 'Check for updates'}</button>}
        </div>
      </div>
      <Switch on={!!u?.auto} set={auto} label="Update automatically" hint="Checks every six hours and installs new versions by itself." />
    </>
  );
}
const KEYS = [['Search anything', 'Ctrl K'], ['Search, when you’re not typing', '/'], ['Play or pause audio', 'Space'], ['Jump 10 seconds in the audio player', '← →'], ['Close what’s open', 'Esc']];
const Keys = () => <><h2>Shortcuts</h2><dl className="keys">{KEYS.map(([l, k]) => <div key={l}><dt>{l}</dt><dd>{k.split(' ').map((x) => <kbd key={x}>{x}</kbd>)}</dd></div>)}</dl></>;
const KIND = { download: 'Download', request: 'Request', indexers: 'Indexers', disk: 'Disk space', scan: 'Virus scan', safety: 'Safety' };
function Alerts() {
  const { say } = useApp(), { data, error } = useData('/notifications', { maxAge: 10000, every: 30000 }), [busy, setBusy] = useState(false);
  const test = async () => { setBusy(true); try { await api('/notifications/test', { method: 'POST' }); say('ok', 'Sent. It should reach your phone in a second or two.'); } catch (e) { say('err', e.message); } setBusy(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(data.topic); say('ok', 'Copied.'); } catch { say('err', 'Copying is blocked here. Select the address and copy it by hand.'); } };
  return (
    <>
      <h2>Phone notifications</h2>
      <p className="soft lede">Radiant, Radarr, Sonarr, Lidarr and Seerr send alerts through ntfy, which runs on this PC: downloads that finish, requests, indexers that stop working, low disk space and game scan results.</p>
      {error && !data ? <div className="note">{error}</div> : !data ? <p className="soft">Checking ntfy</p> : !data.topic ? <div className="note">ntfy isn&rsquo;t set up yet.</div> : (
        <>
          <ol className="steps">
            <li>Install the <b>ntfy</b> app on your phone (Android or iPhone).</li>
            <li>Tap <b>+</b>, turn on <b>Use another server</b>, and paste this address:<span className="topic"><code>{data.topic}</code><button className="btn tile small" onClick={copy}><Copy size={15} />Copy</button></span></li>
            <li>{data.away ? <>Away from home, add a second subscription with this address while Tailscale is on:<span className="topic"><code>{data.away}</code><button className="btn tile small" onClick={async () => { try { await navigator.clipboard.writeText(data.away); say('ok', 'Copied.'); } catch { say('err', 'Copying is blocked here.'); } }}><Copy size={15} />Copy</button></span></> : <>Your phone must be on the same Wi-Fi as this PC. Away from home, use Tailscale and swap the IP for this PC&rsquo;s Tailscale address.</>}</li>
          </ol>
          <Line label="Send a test" hint="Check that your phone gets it."><button className="btn tile small" disabled={busy} onClick={test}><Bell size={16} />Send test</button></Line>
          <h3 className="sub">Recent</h3>
          {data.items.length ? <ul className="events">{data.items.slice(0, 12).map((n) => <li key={n.id}><small>{KIND[n.kind] || 'Note'}, {ago(n.at)}</small><b>{n.title}</b><span className="soft">{n.message}</span></li>)}</ul> : <p className="soft">Nothing sent yet.</p>}
        </>
      )}
    </>
  );
}
function Sharing() {
  const { data } = useData('/shares', { maxAge: 10000 });
  const live = (data || []).filter((x) => !x.expired);
  return (
    <>
      <h2>Sharing</h2>
      <p className="soft lede">Let friends or family watch what you choose, through Plex, Jellyfin or a guest view of Radiant. Guests can&rsquo;t download, request, or see anything else here.</p>
      <Line label="Share library" hint="Make an invite with the libraries and the end date you pick."><a className="btn lit small" href="#/shared"><ShareNetwork size={16} />Share</a></Line>
      <Line label="Shared with" hint={!data ? 'Checking' : live.length ? `${live.length} ${live.length === 1 ? 'person' : 'people'}: ${live.map((x) => x.name).join(', ')}` : 'Nobody right now'}><a className="btn tile small" href="#/shared"><UsersThree size={16} />See all</a></Line>
    </>
  );
}
function TorBox() {
  const { say } = useApp(), { data } = useData('/torbox', { maxAge: 5000 }), [k, setK] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const r = await api('/torbox/key', { method: 'POST', body: { key: k } }); setK(''); put('/torbox', { ...r, canSave: data?.canSave }); say('ok', 'TorBox is connected.'); } catch (e) { say('err', e.message); }
    setBusy(false);
  };
  const drop = async () => { setBusy(true); try { const r = await api('/torbox/key', { method: 'DELETE' }); put('/torbox', r); say('ok', 'TorBox key removed.'); } catch (e) { say('err', e.message); } setBusy(false); };
  return (
    <>
      <h2>TorBox</h2>
      <p className="soft lede">A cloud torrent service. Releases it already has show <b>Cached</b>: play them straight away, or save them to your library at full speed with no seeding. Needs the Essential plan or higher.</p>
      {!data ? <p className="soft">Checking</p> : data.connected ? (
        <>
          <Line label="Connected" hint={`${data.plan} plan${data.expires ? `, renews ${new Date(data.expires).toLocaleDateString()}` : ''}`}><button className="btn tile small" disabled={busy} onClick={drop}><Trash size={16} />Remove key</button></Line>
          {!data.canSave && <div className="note">Playing works now. Saving to your library needs one rebuild on the PC first, so Radiant can write to D:\data\torrents\torbox: <code>cd D:\radiant-stack; docker compose up -d radiant</code></div>}
        </>
      ) : (
        <>
          {data.error && <div className="note">{data.error}</div>}
          <ol className="steps">
            <li>Open <b>torbox.app</b> → <b>Settings</b> → <b>API key</b> and copy it.</li>
            <li>Paste it here. It&rsquo;s kept on your PC only and never shown to guests.</li>
          </ol>
          <div className="tb-key">
            <input type="password" autoComplete="off" spellCheck={false} placeholder="TorBox API key" value={k} onChange={(e) => setK(e.target.value)} aria-label="TorBox API key" />
            <button className="btn lit small" disabled={busy || k.trim().length < 16} onClick={save}><Lightning size={16} weight="fill" />Connect</button>
          </div>
        </>
      )}
    </>
  );
}
function Account() {
  const { signOut } = useApp();
  return (
    <>
      <h2>Account and apps</h2>
      <div className="me"><img src="/icon.gif" alt="" width="72" height="72" onError={(e) => { e.currentTarget.src = '/logo.webp'; }} /><div><h3>Signed in</h3><p className="soft">Your choices on these pages are kept in this browser.</p></div></div>
      <Line label="The apps behind Radiant" hint="See what's running, or open Radarr, Sonarr and the rest."><a className="btn tile small" href="#/services"><ArrowSquareOut size={16} />Open</a></Line>
      <Line label="Run setup again" hint="Walk through network, storage, VPN, sign-ins and wiring again. Nothing is reset until you change it."><a className="btn tile small" href="#/setup"><Sparkle size={16} />Run setup</a></Line>
      <Line label="Sign out" hint="You'll need your password to come back."><button className="btn tile small" onClick={signOut}><SignOut size={16} />Sign out</button></Line>
    </>
  );
}
function TvPart() {
  return <><h2>TV app</h2><p className="soft">Radiant on your Roku TV: the same catalogue, library and TorBox, with the remote.</p><SignInTv /><GetTvApp /></>;
}
const PARTS = [['look', 'Look', Palette, Look], ['home', 'Home page', House, HomeRows], ['playback', 'Playback', PlayCircle, Playback], ['downloads', 'Downloads', DownloadSimple, Down], ['torbox', 'TorBox', Lightning, TorBox], ['alerts', 'Notifications', Bell, Alerts], ['share', 'Sharing', ShareNetwork, Sharing], ['storage', 'Storage', HardDrives, Storage], ['opening', 'Opening', SpeakerHigh, Opening], ['updates', 'Updates', ArrowsClockwise, Updates], ['tv', 'TV app', MonitorPlay, TvPart], ['shortcuts', 'Shortcuts', Keyboard, Keys], ['account', 'Account and apps', UserCircle, Account]];
export default function Settings({ tab }) {
  const { update } = useApp(), [id, , , Part] = PARTS.find(([k]) => k === tab) || PARTS[0];
  return (
    <div className="page">
      <header className="page-head"><h1>Settings</h1></header>
      <div className="settings">
        <nav aria-label="Settings">{PARTS.map(([k, l, I]) => <a key={k} href={`#/settings/${k}`} className={k === id ? 'on' : ''} aria-current={k === id ? 'page' : undefined}><I size={20} weight={k === id ? 'fill' : 'regular'} />{l}{k === 'updates' && update?.available && <i className="dot" />}</a>)}</nav>
        <section key={id} className="panel glass"><Part /></section>
      </div>
    </div>
  );
}

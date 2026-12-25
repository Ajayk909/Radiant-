import { BookOpenText, Binoculars, Broom, CaretLeft, ChartBar, ClosedCaptioning, FileZip, MusicNotes, Recycle, ShieldCheck, HandWaving, Waveform, Lock, EnvelopeSimple, Tag, FlowerLotus, GameController, Joystick, HardDrive, Thermometer, WarningCircle } from '@phosphor-icons/react';
import { siPlex, siJellyfin, siRadarr, siSonarr, siQbittorrent, siNtfy, siAuthelia } from 'simple-icons';
import { fmtBytes } from '../api.js';
import { useData } from '../lib/data.js';

// The stack drawn the way a title travels through it. Light runs along a link only while both ends are up.
const AT = { seerr: [8, 50], radarr: [28, 17], sonarr: [28, 50], lidarr: [28, 76], prowlarr: [50, 50], flaresolverr: [50, 78], qbittorrent: [70, 50], plex: [91, 17], jellyfin: [91, 50], navidrome: [91, 76] };
const LINKS = [['seerr', 'radarr'], ['seerr', 'sonarr'], ['radarr', 'prowlarr'], ['sonarr', 'prowlarr'], ['lidarr', 'prowlarr'], ['prowlarr', 'qbittorrent'], ['qbittorrent', 'plex'], ['qbittorrent', 'jellyfin'], ['qbittorrent', 'navidrome'], ['flaresolverr', 'prowlarr']];
const JOB = { seerr: 'Takes requests', radarr: 'Manages movies', sonarr: 'Shows and anime', lidarr: 'Manages music', prowlarr: 'Searches indexers', flaresolverr: 'Gets past site checks', qbittorrent: 'Downloads', plex: 'Plays it', jellyfin: 'Plays it', navidrome: 'Streams music',
  bazarr: 'Finds subtitles for movies and shows', cleanuparr: 'Removes stalled, slow and fake downloads', unpackerr: 'Extracts archived downloads', recyclarr: 'Keeps quality settings sensible each night', tautulli: 'Counts what gets watched in Plex', ntfy: 'Sends alerts to your phone',
  authelia: 'Asks for your password and code before admin apps open', wizarr: 'Sends watch-only invites for Plex and Jellyfin', beets: 'Tags and files music Radiant downloads',
  shoko: 'Recognises anime episodes for Plex and Jellyfin', romm: 'Your ROMs, with covers and play in the browser', gamevault: 'Your PC games library', scrutiny: 'Watches disk health and temperature', kavita: 'Reads your manga, manhwa and books, with its own reader' };
const HELPERS = ['bazarr', 'cleanuparr', 'unpackerr', 'recyclarr', 'tautulli', 'ntfy'];
const EXTRAS = ['kavita', 'authelia', 'wizarr', 'beets', 'shoko', 'romm', 'gamevault', 'scrutiny'];
const LOGO = { plex: siPlex, jellyfin: siJellyfin, radarr: siRadarr, sonarr: siSonarr, qbittorrent: siQbittorrent, ntfy: siNtfy, authelia: siAuthelia };
const GLYPH = { seerr: HandWaving, prowlarr: Binoculars, flaresolverr: ShieldCheck, lidarr: MusicNotes, navidrome: Waveform, bazarr: ClosedCaptioning, cleanuparr: Broom, unpackerr: FileZip, recyclarr: Recycle, tautulli: ChartBar,
  wizarr: EnvelopeSimple, beets: Tag, shoko: FlowerLotus, romm: Joystick, gamevault: GameController, scrutiny: HardDrive, kavita: BookOpenText };
// Admin apps open through the sign-in gateway; everything else at this PC's address
const hrefOf = (s) => (s.href || (s.port ? `${location.protocol}//${location.hostname}:${s.port}${s.path}` : undefined));
const hoursAs = (h) => (h == null ? null : h < 48 ? `${h} hours on` : h < 24 * 400 ? `${Math.round(h / 24)} days on` : `${(h / 8766).toFixed(1)} years on`);

// Every disk Scrutiny watches: health, heat, and space left on the download drive
function Disks() {
  const { data, error } = useData('/disks', { every: 60000, maxAge: 30000 });
  if (error && !data) return null;
  const low = data?.free != null && data.free < 30 * 1024 ** 3;
  return (
    <section className="block">
      <div className="block-head"><h2>Disks</h2><span className="soft">{data?.collector ? `Checked ${new Date(data.collector).toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}` : 'Checked every 15 minutes'}</span></div>
      {!data ? <ul className="disks"><li className="disk tile bone" /></ul>
        : !data.disks.length ? <div className="note">{data.ok ? 'Scrutiny hasn’t received a disk check yet. The "Radiant - Disk health" task sends one every 15 minutes.' : 'Scrutiny isn’t answering.'}</div>
        : (
          <ul className="disks">{data.disks.map((d, i) => {
            const hot = d.temp != null && d.temp >= 60;
            return (
              <li key={d.id} className={`disk tile ${d.health !== 'good' ? 'bad' : ''}`} style={{ '--i': i }}>
                <span className="node-face">{d.health === 'good' ? <HardDrive size={28} weight="duotone" /> : <WarningCircle size={28} weight="fill" />}</span>
                <div className="disk-main">
                  <b title={d.device}>{d.name}</b>
                  <small className={d.health === 'good' ? 'good-t' : 'warn'}>{d.health === 'good' ? 'Healthy' : d.reason}</small>
                  <span className="disk-facts">
                    {d.temp != null && <span className={hot ? 'warn' : ''}><Thermometer size={15} weight="duotone" />{d.temp} °C{hot ? ', running hot' : ''}</span>}
                    {d.capacity && <span>{fmtBytes(d.capacity)}</span>}
                    {d.hours != null && <span>{hoursAs(d.hours)}</span>}
                  </span>
                </div>
              </li>
            );
          })}
          {data.free != null && (
            <li className={`disk tile space ${low ? 'bad' : ''}`}>
              <span className="node-face"><HardDrive size={28} weight="duotone" /></span>
              <div className="disk-main"><b>Download drive</b><small className={low ? 'warn' : 'good-t'}>{fmtBytes(data.free)} free{low ? ': under 30 GB, downloads may stop' : ''}</small><span className="disk-facts"><span>You get a phone alert below 30 GB</span></span></div>
            </li>
          )}</ul>
        )}
    </section>
  );
}
function Tiles({ ids, list }) {
  return (
    <ul className="helpers">{ids.map((id, i) => {
      const s = (list || []).find((x) => x.id === id) || { id, name: id }, href = hrefOf(s), Tag2 = href ? 'a' : 'div';
      return (
        <li key={id} style={{ '--i': i }}>
          <Tag2 className={`helper tile ${list ? (s.up ? 'up' : 'down') : 'wait'}`} {...(href ? { href, target: '_blank', rel: 'noreferrer' } : {})}>
            <span className="node-face"><Logo id={id} /></span>
            <span><b>{s.name}{s.gated && <Lock size={13} weight="fill" className="gate" aria-label="Opens after sign-in" />}</b><small>{list && !s.up ? 'Not answering' : JOB[id]}</small>{!href && <small className="soft">Runs in the background, no page to open</small>}</span>
          </Tag2>
        </li>
      );
    })}</ul>
  );
}
function Logo({ id }) {
  const G = GLYPH[id];
  return LOGO[id] ? <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={LOGO[id].path} /></svg> : <G size={28} weight="fill" />;
}
const curve = ([x1, y1], [x2, y2]) => { const a = x1 * 10, b = y1 * 5, c = x2 * 10, d = y2 * 5, m = (a + c) / 2; return a === c ? `M${a} ${b}L${c} ${d}` : `M${a} ${b}C${m} ${b} ${m} ${d} ${c} ${d}`; };

export default function Services() {
  const { data: list, error: err } = useData('/services', { every: 10000, maxAge: 5000 });
  const up = Object.fromEntries((list || []).map((s) => [s.id, s.up])), down = (list || []).filter((s) => !s.up);
  const nodes = list || Object.keys(AT).map((id) => ({ id, name: '' }));
  return (
    <div className="page">
      <header className="svc-head">
        <a className="btn quiet small" href="#/settings/account"><CaretLeft size={14} weight="bold" />Settings</a>
        <h1>The apps behind Radiant</h1>
        <p className="soft">Requests on the left, downloads in the middle, playback on the right.</p>
        <p role="status">{!list ? 'Checking every app' : down.length ? `${down.map((s) => s.name).join(' and ')} ${down.length > 1 ? 'are' : 'is'} not answering.` : 'Everything is running.'}</p>
      </header>
      {err && <div className="note">{err}</div>}
      <div className="map glass">
        <svg viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
          {LINKS.map(([a, b], i) => {
            const p = curve(AT[a], AT[b]);
            return <g key={a + b}><path d={p} className="wire" />{up[a] && up[b] && <path d={p} className="pulse" pathLength="100" style={{ animationDelay: `${-i * 0.55}s` }} />}</g>;
          })}
        </svg>
        {nodes.filter((s) => AT[s.id]).map((s, i) => (
          <a key={s.id} className={`node ${s.id === 'prowlarr' ? 'above' : ''} ${list ? (s.up ? 'up' : 'down') : 'wait'}`} style={{ left: `${AT[s.id][0]}%`, top: `${AT[s.id][1]}%`, '--i': i }} href={hrefOf(s)} target="_blank" rel="noreferrer" title={s.gated ? 'Opens after you sign in with your password and code' : undefined}>
            <span className="node-face"><Logo id={s.id} /></span>
            <span className="node-t"><b>{s.name}</b><small>{list ? (s.up ? JOB[s.id] : 'Not answering') : ''}</small></span>
          </a>
        ))}
      </div>
      <Disks />
      <section className="block">
        <h2>Helpers</h2>
        <Tiles ids={HELPERS} list={list} />
      </section>
      <section className="block">
        <div className="block-head"><h2>More apps</h2>{(list || []).some((x) => x.gated) && <span className="soft"><Lock size={14} weight="fill" /> Admin apps ask for your password and a code first</span>}</div>
        <Tiles ids={EXTRAS.filter((id) => !list || list.some((x) => x.id === id))} list={list} />
      </section>
    </div>
  );
}

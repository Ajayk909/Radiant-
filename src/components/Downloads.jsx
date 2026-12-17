import { useMemo, useState } from 'react';
import { ArrowsClockwise, Broom, CaretDown, CheckCircle, DownloadSimple, FolderOpen, HardDrives, Hourglass, Pause, Play, Tag, Trash, WarningCircle } from '@phosphor-icons/react';
import { api, fmtBytes, fmtEta, matchTitle, parseRelease, tmdb } from '../api.js';
import { useApp } from '../App.jsx';
import { load, useData } from '../lib/data.js';
import { pc } from '../lib/play.js';
import { STREAM_ICON } from './Nav.jsx';
import { VpnBanner } from './Releases.jsx';

export const stateOf = (t) => {
  const s = t.state;
  return /error|missing/i.test(s) ? 'Stopped by an error' : t.progress >= 1 ? 'Ready' : /stopped|paused/i.test(s) ? 'Paused' : /stalled/i.test(s) ? 'Waiting for people to share'
    : /meta/i.test(s) ? 'Fetching details' : /queued/i.test(s) ? 'Queued' : /check/i.test(s) ? 'Checking files' : /moving/i.test(s) ? 'Moving files' : 'Downloading';
};
const KIND = { radarr: ['Movie', 'movies'], sonarr: ['Show', 'tv'], 'tv-sonarr': ['Show', 'tv'], music: ['Music', 'music'], lidarr: ['Music', 'music'], games: ['Game', 'games'], audiobooks: ['Audiobook', 'audiobooks'], books: ['Book', 'books'] };

// What Beets made of music Radiant downloaded: tagged and filed in the music library, or why not
function Filed({ f, hash }) {
  const { say } = useApp(), [busy, setBusy] = useState(false);
  if (!f) return null;
  const again = async () => { setBusy(true); try { await api(`/music/refile/${hash}`, { method: 'POST' }); say('ok', 'Beets will try again in a moment.'); load('/music/filed').catch(() => {}); } catch (e) { say('err', e.message); } setBusy(false); };
  if (f.state === 'filed') return <p className="filed good-t"><CheckCircle size={16} weight="fill" />Tagged and filed{f.album ? `: ${f.album}` : ''}</p>;
  if (f.state === 'unmatched' || f.state === 'failed') return <p className="filed warn"><WarningCircle size={16} weight="fill" /><span>Not filed: {f.reason || 'Beets couldn\u2019t match it'}</span><button className="link-btn" disabled={busy} onClick={again}><ArrowsClockwise size={14} />Try again</button></p>;
  return <p className="filed soft">{f.state === 'queued' || f.state === 'tagging' ? <Tag size={16} weight="duotone" /> : <Hourglass size={16} weight="duotone" />}{f.state === 'tagging' ? 'Beets is tagging it' : 'Waiting for Beets to tag it'}</p>;
}

function Item({ t, act, filed }) {
  const { play, remove, say } = useApp();
  const bad = t.st.startsWith('Stopped'), done = t.progress >= 1, paused = t.st === 'Paused' || bad, name = t.match?.title || t.info.name, playable = done && !['books', 'games'].includes(t.category);
  const [kind, stream] = KIND[t.category] || ['Download', 'movies'], Icon = STREAM_ICON[stream], art = t.match?.poster && tmdb(t.match.poster, 'w185');
  const me = { hash: t.hash, title: name, ...(t.match ? { id: t.match.id, type: t.match.type, poster: t.match.poster, backdrop: t.match.backdrop, year: t.match.year } : {}) };
  const reveal = async () => { try { const [f] = await api(`/files?hash=${t.hash}`); if (f) await pc.reveal(f.file); } catch (e) { say('err', e.message); } };
  return (
    <article className="dl tile">
      <div className="dl-art">{art ? <img src={art} alt="" /> : <Icon size={28} weight="duotone" />}</div>
      <div className="dl-main">
        <h3 title={t.name}>{name}</h3>
        <p className="soft">{[kind, ...t.info.tags.slice(0, 4)].join(', ')}</p>
        {!done && <div className={`line ${bad ? 'bad' : paused ? 'off' : ''}`} role="progressbar" aria-label={`${name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(t.progress * 100)}><i style={{ transform: `scaleX(${t.progress})` }} /></div>}
        <p className={`dl-sub ${bad ? 'warn' : ''}`}>
          <span>{t.st}</span><span>{done ? fmtBytes(t.size) : `${(t.progress * 100).toFixed(1)}% of ${fmtBytes(t.size)}`}</span>
          {t.dlspeed > 0 && <span>{fmtBytes(t.dlspeed)}/s</span>}{t.st === 'Downloading' && <span>{fmtEta(t.eta)} left</span>}{done && t.upspeed > 0 && <span>Sharing at {fmtBytes(t.upspeed)}/s</span>}
        </p>
        {t.category === 'music' && done && <Filed f={filed} hash={t.hash} />}
      </div>
      <div className="dl-do">
        {playable && <span className="split"><button className="btn lit" onClick={() => play(me)}><Play size={17} weight="fill" />Play</button><button className="btn lit" onClick={() => play(me, { ask: true })} aria-label={`Choose a player for ${name}`} title="Choose a player"><CaretDown size={15} weight="bold" /></button></span>}
        {!done && <button className="btn round tile" onClick={() => act(t.hash, paused ? 'resume' : 'pause')} aria-label={`${paused ? 'Resume' : 'Pause'} ${name}`} title={paused ? 'Resume' : 'Pause'}>{paused ? <Play size={18} weight="fill" /> : <Pause size={18} weight="fill" />}</button>}
        {playable && pc && <button className="btn round tile" onClick={reveal} aria-label={`Show ${name} in its folder`} title="Show in folder"><FolderOpen size={18} /></button>}
        <button className="btn round tile bin" onClick={() => remove(me)} aria-label={`Delete ${name}`} title="Delete from this PC"><Trash size={18} /></button>
      </div>
    </article>
  );
}

const since = (t) => { const h = (Date.now() - t) / 3.6e6; return h < 1 ? 'in the last hour' : h < 24 ? `${Math.round(h)} h ago` : `${Math.round(h / 24) === 1 ? '1 day' : `${Math.round(h / 24)} days`} ago`; };
// What Cleanuparr took out of the queue, and why. It asks Radarr, Sonarr or Lidarr for another release each time.
function Removed() {
  const { data } = useData('/cleanups', { every: 60000, maxAge: 30000 }), [all, setAll] = useState(false);
  const xs = (data || []).filter((x) => x.removed || x.reason);
  if (!xs.length) return null;
  const cut = all ? xs : xs.slice(0, 4);
  return (
    <section className="block removed">
      <div className="block-head"><h2><Broom size={22} weight="duotone" />Removed automatically</h2><span className="soft">Stalled, very slow or fake downloads. A replacement is searched for each time.</span></div>
      <ul className="events">{cut.map((x, i) => <li key={i}><small>{x.at ? since(x.at) : ''}</small><b>{x.name || 'A download'}</b><span className="soft">{x.reason || 'Removed by Cleanuparr'}</span></li>)}</ul>
      {xs.length > cut.length && <button className="btn tile small" onClick={() => setAll(true)}>Show all {xs.length}</button>}
    </section>
  );
}

export default function Downloads() {
  const { say } = useApp(), [show, setShow] = useState('all');
  const { data: items, error } = useData('/downloads', { every: 3000, maxAge: 0 }), { data: disk } = useData('/disk', { every: 20000 });
  const { data: movies } = useData('/library/movies'), { data: tv } = useData('/library/tv'), { data: filed } = useData('/music/filed', { every: 15000, maxAge: 5000 });
  const rows = useMemo(() => {
    const lib = [...(movies || []), ...(tv || [])];
    return (items || []).map((t) => ({ ...t, st: stateOf(t), info: parseRelease(t.name), match: matchTitle(t.name, lib) }))
      .sort((a, b) => (a.progress >= 1) - (b.progress >= 1) || b.dlspeed - a.dlspeed || (b.added || 0) - (a.added || 0));
  }, [items, movies, tv]);
  const act = async (h, a) => { try { await api(`/downloads/${h}/${a}`, { method: 'POST' }); setTimeout(() => load('/downloads').catch(() => {}), 500); } catch (e) { say('err', e.message); } };
  const speed = rows.reduce((a, x) => a + x.dlspeed, 0), short = disk?.free != null && disk.pending > disk.free;
  const done = rows.filter((r) => r.progress >= 1), busy = rows.filter((r) => r.progress < 1), list = show === 'all' ? rows : show === 'busy' ? busy : done;
  return (
    <div className="page">
      <header className="page-head">
        <h1>Downloads</h1>
        {rows.length > 0 && <div className="seg">{[['all', `All ${rows.length}`], ['busy', `Arriving ${busy.length}`], ['done', `Ready ${done.length}`]].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>}
      </header>
      <div className="facts-bar glass">
        <div><DownloadSimple size={28} weight="duotone" /><p><b>{fmtBytes(speed)}/s</b><small>{busy.length ? `${busy.length} on the way` : 'Nothing on the way'}</small></p></div>
        <div className={short ? 'warn' : ''}><HardDrives size={28} weight="duotone" /><p><b>{disk?.free != null ? `${fmtBytes(disk.free)} free` : 'Checking space'}</b><small>{short ? `Not enough room: ${fmtBytes(disk.pending)} still to come` : disk?.pending ? `${fmtBytes(disk.pending)} still to come` : 'On your download drive'}</small></p></div>
        {busy.length > 1 && <span className="dl-do"><button className="btn tile small" onClick={() => act('all', 'pause')}><Pause size={15} weight="fill" />Pause all</button><button className="btn tile small" onClick={() => act('all', 'resume')}><Play size={15} weight="fill" />Resume all</button></span>}
      </div>
      <VpnBanner />
      {error && <div className="note">{error}</div>}
      {items && !list.length && <div className="empty"><h3>{rows.length ? 'Nothing in this group' : 'No downloads'}</h3><p>{rows.length ? 'Choose another group above.' : 'Pick a movie, a show or an album and it will arrive here.'}</p>{!rows.length && <a className="btn lit" href="#/s/movies">Find a movie</a>}</div>}
      <div className="dls">{list.map((t) => <Item key={t.hash} t={t} act={act} filed={filed?.[t.hash]} />)}</div>
      <Removed />
    </div>
  );
}

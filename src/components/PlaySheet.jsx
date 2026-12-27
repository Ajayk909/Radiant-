import { useEffect, useState } from 'react';
import { ArrowSquareOut, CaretLeft, Check, Copy, DownloadSimple, FolderOpen, Monitor, Play, PlayCircle, Timer } from '@phosphor-icons/react';
import { siJellyfin, siPlex, siVlcmediaplayer } from 'simple-icons';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { isAudio, pc, pcPlayers } from '../lib/play.js';
import { setPref, usePrefs } from '../lib/prefs.js';
import { appLink, copyText, phone, savePlaylist, vlcLinks } from '../lib/vlc.js';
import Lottie from './Lottie.jsx';
import Sheet from './Sheet.jsx';
import { Logo } from './Brand.jsx';

const Glyph = ({ i, color }) => <svg width="30" height="30" viewBox="0 0 24 24" fill={color} aria-hidden="true"><path d={i.path} /></svg>;
// Everything that can play a file here: players on this PC, Radiant itself, VLC by link, and your servers.
export function usePlayers() {
  const [mine, setMine] = useState([]);
  useEffect(() => { let live = true; pcPlayers().then((x) => live && setMine(x)); return () => { live = false; }; }, []);
  const localVlc = mine.some((p) => p.id === 'vlc');
  return [
    ...mine.map((p) => ({ ...p, hint: 'On this PC', face: p.icon ? <img src={p.icon} alt="" width="32" height="32" /> : <Monitor size={30} weight="duotone" /> })),
    { id: 'radiant', name: 'Radiant', hint: 'Right here', face: <Logo size={34} /> },
    { id: 'vlc-link', name: localVlc ? 'VLC link' : 'VLC', hint: phone ? 'Opens the VLC app' : 'Stream in VLC', face: <Glyph i={siVlcmediaplayer} color="#f08a24" /> },
    { id: 'plex', name: 'Plex', hint: 'Opens Plex', face: <Glyph i={siPlex} color="#d99500" /> },
    { id: 'jellyfin', name: 'Jellyfin', hint: 'Opens Jellyfin', face: <Glyph i={siJellyfin} color="#8a63c9" /> },
  ];
}

// VLC: one file or a whole season, as a playlist of stream links that stop working after a few hours
function VlcPanel({ what, files, file, onBack, always }) {
  const { say } = useApp();
  const season = file.season != null ? files.filter((f) => f.season === file.season) : [];
  const [scope, setScope] = useState('one'), [links, setLinks] = useState(null), [err, setErr] = useState(null), [tried, setTried] = useState(false);
  const pick = scope === 'season' ? season : [file];
  const name = scope === 'season' ? `${what.title}, season ${file.season}` : files.length > 1 ? `${what.title}, ${file.label}` : what.title;
  useEffect(() => {
    let live = true; setLinks(null); setErr(null);
    vlcLinks(pick, name).then((x) => live && setLinks(x)).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [scope, file.file]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (always) setPref('player', 'vlc-link'); setPref('last', 'vlc-link'); }, [always]);
  const open = () => {
    if (!links) return;
    if (phone && appLink(links.links[0])) {
      // A phone opens the VLC app with the first link; if nothing happens, the fallbacks show below
      location.href = appLink(links.links[0]);
      setTimeout(() => setTried(true), 1600);
    } else { savePlaylist(name, links.links); say('ok', `Saved ${name}.m3u. Open it to play in VLC.`); }
  };
  const copy = async () => { if (links && await copyText(links.links.map((l) => l.url).join('\n'))) say('ok', links.links.length > 1 ? `Copied ${links.links.length} stream links.` : 'Copied the stream link.'); };
  return (
    <div className="vlc">
      <div className="file-line">
        <button className="btn quiet small" onClick={onBack}><CaretLeft size={14} weight="bold" />Players</button>
        <p>{name}</p>
      </div>
      {season.length > 1 && (
        <div className="seg vlc-scope" role="group" aria-label="What to play">
          <button className={scope === 'one' ? 'on' : ''} aria-pressed={scope === 'one'} onClick={() => setScope('one')}>This episode</button>
          <button className={scope === 'season' ? 'on' : ''} aria-pressed={scope === 'season'} onClick={() => setScope('season')}>Season {file.season}, {season.length} episodes in order</button>
        </div>
      )}
      {err ? <div className="note err">{err}</div> : !links ? <div className="vlc-wait" role="status"><Lottie name="loader" size={70} /><span>Making the links</span></div> : (
        <>
          <div className="vlc-do">
            <button className="btn lit" onClick={open} data-autofocus>{phone ? <><Play size={18} weight="fill" />Open in VLC</> : <><DownloadSimple size={18} weight="bold" />Get the playlist for VLC</>}</button>
            <button className="btn tile" onClick={copy}><Copy size={18} />{links.links.length > 1 ? 'Copy stream links' : 'Copy stream link'}</button>
            {phone && <button className="btn tile" onClick={() => savePlaylist(name, links.links)}><DownloadSimple size={18} />Playlist file</button>}
          </div>
          {tried && <p className="tip">VLC didn&rsquo;t open? Install it, or copy the link and paste it in VLC under <b>Network</b>.</p>}
          <p className="vlc-note"><Timer size={17} weight="duotone" />{(() => { const many = links.links.length > 1; return `${many ? `${links.links.length} episodes, in order. The links stream` : 'The link streams'} from ${links.via === 'jellyfin' ? 'Jellyfin' : 'Radiant'} and stop${many ? '' : 's'} working after ${links.hours} hours. Don\u2019t share ${many ? 'them' : 'it'}.`; })()}</p>
          {!phone && <p className="soft vlc-how">Windows opens the playlist in VLC. Seek and subtitles work like any file.</p>}
        </>
      )}
      <a className="vlc-get" href="https://www.videolan.org/vlc/" target="_blank" rel="noreferrer">No VLC yet? Get it free from videolan.org<ArrowSquareOut size={14} /></a>
    </div>
  );
}

// "What should play this?" A show or an album asks which file first.
export default function PlaySheet({ what, onClose }) {
  const { launch, say, guest, me } = useApp(), { player, last } = usePrefs(), players = usePlayers();
  const [files, setFiles] = useState(what.file ? [what.file] : null), [file, setFile] = useState(what.file || null);
  const [err, setErr] = useState(null), [always, setAlways] = useState(false), [busy, setBusy] = useState(null), [vlc, setVlc] = useState(!!what.vlc);
  useEffect(() => {
    if (what.file) return undefined;
    let live = true;
    api(`/files?${what.hash ? `hash=${what.hash}` : `type=${what.type}&id=${what.id}`}`)
      .then((x) => { if (live) { setFiles(x); if (x.length === 1) setFile(x[0]); } }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [what]);
  const go = async (id) => {
    if (id === 'vlc-link') { setVlc(true); return; }
    setBusy(id);
    if (await launch(id, file, what)) { setPref('last', id); if (always) setPref('player', id); onClose(); } else setBusy(null);
  };
  const list = file && isAudio(file.file) ? players.filter((p) => !['plex', 'jellyfin'].includes(p.id)) : players;
  const mark = (id) => (player === id ? 'Always used' : last === id ? 'Used last time' : null);
  return (
    <Sheet title={file || !files ? `Play ${what.title}` : what.title} onClose={onClose} className="play">
      {err ? <div className="note">{err}</div>
        : !files ? <div className="waiting-box"><Lottie name="loader" size={110} /></div>
        : !files.length ? <div className="note">There&rsquo;s nothing to play for this title yet.</div>
        : !file ? <ul className="files">{files.map((f) => <li key={f.file}><button onClick={() => setFile(f)}><Play size={16} weight="fill" /><span>{f.label}</span><small>{fmtBytes(f.size)}</small></button></li>)}</ul>
        : vlc ? <VlcPanel what={what} files={files} file={file} always={always} onBack={() => setVlc(false)} />
        : (
          <>
            <div className="file-line">
              {files.length > 1 && <button className="btn quiet small" onClick={() => setFile(null)}><CaretLeft size={14} weight="bold" />All files</button>}
              <p>{files.length > 1 || what.file ? file.label : [file.quality, file.codec, fmtBytes(file.size)].filter(Boolean).join(', ')}</p>
            </div>
            <div className="players">{list.map((p) => (
              <button key={p.id} className={`player ${player === p.id ? 'usual' : last === p.id ? 'last' : ''}`} disabled={!!busy} onClick={() => go(p.id)}>
                <span className="face">{p.face}</span><b>{p.name}</b><small>{busy === p.id ? 'Opening' : mark(p.id) || p.hint}</small>{player === p.id && <Check size={15} weight="bold" />}
              </button>))}
            </div>
            {!pc && !phone && !guest && <p className="tip"><PlayCircle size={22} weight="duotone" />VLC, mpv and your other PC players open files directly when you use Radiant's Windows app.</p>}
            <footer>
              <label className="tick"><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /><span>Always use this on this device</span></label>
              {pc && <button className="btn quiet small" onClick={() => pc.reveal(file.file).catch((e) => say('err', e.message))}><FolderOpen size={17} />Show in folder</button>}
              {!pc && me?.downloads && (
                <a className="btn quiet small" href={`/api/download?file=${encodeURIComponent(file.file)}`} download onClick={async (e) => {
                  // TorBox first, when it has the very same file: straight from its servers, not through the owner's internet
                  if (!me?.torbox || !what.id) { say('ok', `Saving ${file.label || what.title} (${fmtBytes(file.size)}) to this device.${phone ? ' It goes to your Downloads.' : ''}`); return; }
                  e.preventDefault();
                  say('ok', 'Getting the fastest copy…');
                  const fast = await api(`/download/fast?origin=${encodeURIComponent(location.origin)}&file=${encodeURIComponent(file.file)}&type=${what.type === 'tv' ? 'tv' : 'movie'}&id=${what.id}`).catch(() => ({ url: null }));
                  Object.assign(document.createElement('a'), { href: fast.url || `/api/download?file=${encodeURIComponent(file.file)}`, download: file.file.split('/').pop() }).click();
                  say('ok', `Saving ${file.label || what.title} (${fmtBytes(file.size)})${fast.url ? ' from TorBox' : ''}.${phone ? ' It goes to your Downloads.' : ''}`);
                }}>
                  <DownloadSimple size={17} />Save to this device
                </a>
              )}
            </footer>
          </>
        )}
    </Sheet>
  );
}

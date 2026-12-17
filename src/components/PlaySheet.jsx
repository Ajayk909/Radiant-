import { useEffect, useState } from 'react';
import { CaretLeft, Check, FolderOpen, Monitor, Play, PlayCircle } from '@phosphor-icons/react';
import { siJellyfin, siPlex } from 'simple-icons';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { isAudio, pc, pcPlayers } from '../lib/play.js';
import { setPref, usePrefs } from '../lib/prefs.js';
import Lottie from './Lottie.jsx';
import Sheet from './Sheet.jsx';
import { Logo } from './Brand.jsx';

const Glyph = ({ i, color }) => <svg width="30" height="30" viewBox="0 0 24 24" fill={color} aria-hidden="true"><path d={i.path} /></svg>;
// Everything that can play a file here: players on this PC, Radiant itself, and your servers.
export function usePlayers() {
  const [mine, setMine] = useState([]);
  useEffect(() => { let live = true; pcPlayers().then((x) => live && setMine(x)); return () => { live = false; }; }, []);
  return [
    ...mine.map((p) => ({ ...p, hint: 'On this PC', face: p.icon ? <img src={p.icon} alt="" width="32" height="32" /> : <Monitor size={30} weight="duotone" /> })),
    { id: 'radiant', name: 'Radiant', hint: 'Right here', face: <Logo size={34} /> },
    { id: 'plex', name: 'Plex', hint: 'Opens Plex', face: <Glyph i={siPlex} color="#d99500" /> },
    { id: 'jellyfin', name: 'Jellyfin', hint: 'Opens Jellyfin', face: <Glyph i={siJellyfin} color="#8a63c9" /> },
  ];
}

// "What should play this?" A show or an album asks which file first.
export default function PlaySheet({ what, onClose }) {
  const { launch, say } = useApp(), { player } = usePrefs(), players = usePlayers();
  const [files, setFiles] = useState(what.file ? [what.file] : null), [file, setFile] = useState(what.file || null);
  const [err, setErr] = useState(null), [always, setAlways] = useState(false), [busy, setBusy] = useState(null);
  useEffect(() => {
    if (what.file) return undefined;
    let live = true;
    api(`/files?${what.hash ? `hash=${what.hash}` : `type=${what.type}&id=${what.id}`}`)
      .then((x) => { if (live) { setFiles(x); if (x.length === 1) setFile(x[0]); } }).catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [what]);
  const go = async (id) => { setBusy(id); if (await launch(id, file, what)) { if (always) setPref('player', id); onClose(); } else setBusy(null); };
  const list = file && isAudio(file.file) ? players.filter((p) => !['plex', 'jellyfin'].includes(p.id)) : players;
  return (
    <Sheet title={file || !files ? `Play ${what.title}` : what.title} onClose={onClose} className="play">
      {err ? <div className="note">{err}</div>
        : !files ? <div className="waiting-box"><Lottie name="loader" size={110} /></div>
        : !files.length ? <div className="note">There&rsquo;s nothing to play for this title yet.</div>
        : !file ? <ul className="files">{files.map((f) => <li key={f.file}><button onClick={() => setFile(f)}><Play size={16} weight="fill" /><span>{f.label}</span><small>{fmtBytes(f.size)}</small></button></li>)}</ul>
        : (
          <>
            <div className="file-line">
              {files.length > 1 && <button className="btn quiet small" onClick={() => setFile(null)}><CaretLeft size={14} weight="bold" />All files</button>}
              <p>{files.length > 1 || what.file ? file.label : [file.quality, file.codec, fmtBytes(file.size)].filter(Boolean).join(', ')}</p>
            </div>
            <div className="players">{list.map((p) => (
              <button key={p.id} className={`player ${player === p.id ? 'usual' : ''}`} disabled={!!busy} onClick={() => go(p.id)}>
                <span className="face">{p.face}</span><b>{p.name}</b><small>{busy === p.id ? 'Opening' : player === p.id ? 'Your usual player' : p.hint}</small>{player === p.id && <Check size={15} weight="bold" />}
              </button>))}
            </div>
            {!pc && <p className="tip"><PlayCircle size={22} weight="duotone" />VLC, mpv and your other PC players show up here when you use Radiant in the Media Stack desktop app.</p>}
            <footer>
              <label className="tick"><input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /><span>Always use the one I pick</span></label>
              {pc && <button className="btn quiet small" onClick={() => pc.reveal(file.file).catch((e) => say('err', e.message))}><FolderOpen size={17} />Show in folder</button>}
            </footer>
          </>
        )}
    </Sheet>
  );
}

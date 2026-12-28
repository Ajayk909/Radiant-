import { useEffect, useRef, useState } from 'react';
import { ArrowSquareOut, Check, ClosedCaptioning, Copy, DownloadSimple, Lightning, Play, SpeakerHigh } from '@phosphor-icons/react';
import { langName } from '../lib/langs.js';
import { api, fmtBytes } from '../api.js';
import { useApp } from '../App.jsx';
import { appLink, copyText, phone, playlist } from '../lib/vlc.js';
import Sheet from './Sheet.jsx';

// One release through TorBox: it fetches it in the cloud (instantly when cached), then you play a file
// straight from TorBox or save the files into your library at full speed, with no seeding.
// mode: 'play' (Play button), 'save' (Download button: starts saving once ready), 'choose' (both)
export default function TorBoxSheet({ r, cached, stream, tmdbId, mediaType, canSave, onClose, mode = 'choose' }) {
  const { say, guest } = useApp();
  const [id, setId] = useState(null), [it, setIt] = useState(null), [err, setErr] = useState(null);
  const [pick, setPick] = useState(null), [job, setJob] = useState(null), [busy, setBusy] = useState(null);
  const started = useRef(false);

  // Send it to TorBox once
  useEffect(() => {
    if (started.current) return; started.current = true;
    api('/torbox/add', { method: 'POST', body: { downloadUrl: r.downloadUrl, magnetUrl: r.magnetUrl, hash: r.hash, title: r.title } })
      .then((x) => setId(x.id)).catch((e) => setErr(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Watch it until it's ready
  useEffect(() => {
    if (id == null) return undefined;
    let live = true, t;
    const look = async () => {
      try {
        const x = await api(`/torbox/item/${id}`);
        if (!live) return;
        setIt(x);
        if (x.ready) { setPick((p) => p ?? new Set(x.files.filter((f) => f.video).map((f) => f.id))); return; }
      } catch (e) { if (live) setErr(e.message); return; }
      t = setTimeout(look, 2500);
    };
    look();
    return () => { live = false; clearTimeout(t); };
  }, [id]);

  // Opened again while it's saving: show how far it is
  useEffect(() => {
    if (id == null || guest) return;
    api('/torbox/jobs').then((all) => { const j = all.find((x) => x.id === String(id)); if (j && ['saving', 'importing'].includes(j.state)) setJob(j); }).catch(() => {});
  }, [id, guest]);

  // Saving: follow the job
  useEffect(() => {
    if (!job || ['done', 'failed'].includes(job.state)) return undefined;
    const t = setInterval(async () => {
      const all = await api('/torbox/jobs').catch(() => []);
      const j = all.find((x) => x.id === job.id); if (j) setJob(j);
    }, 1500);
    return () => clearInterval(t);
  }, [job]);

  const link = (f) => api('/torbox/play', { method: 'POST', body: { id, fileId: f.id, name: f.name, origin: location.origin } }).then((x) => x.url);
  const vlc = async (f) => {
    setBusy(`vlc${f.id}`);
    try {
      const url = await link(f), l = { url, label: f.name };
      const app = appLink(l);
      if (app) location.href = app;
      else {
        const u = URL.createObjectURL(new Blob([playlist([l])], { type: 'audio/x-mpegurl' }));
        Object.assign(document.createElement('a'), { href: u, download: 'TorBox.m3u' }).click();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
        say('ok', 'Open the downloaded playlist in VLC.');
      }
    } catch (e) { say('err', e.message); }
    setBusy(null);
  };
  // Straight from TorBox's servers to this device (nothing goes through the home connection)
  const device = async (f) => {
    setBusy(`dev${f.id}`);
    try {
      const url = await link(f);
      Object.assign(document.createElement('a'), { href: url, download: f.name, rel: 'noopener' }).click();
      say('ok', `Downloading ${f.name} (${fmtBytes(f.size)}) to this device.${phone ? ' It goes to your Downloads.' : ''}`);
    } catch (e) { say('err', e.message); }
    setBusy(null);
  };
  const open = async (f) => { setBusy(`open${f.id}`); try { window.open(await link(f), '_blank', 'noopener'); } catch (e) { say('err', e.message); } setBusy(null); };
  const copy = async (f) => { try { say((await copyText(await link(f))) ? 'ok' : 'err', 'Link copied. It works for a few hours.'); } catch (e) { say('err', e.message); } };
  const save = async () => {
    setBusy('save');
    try { setJob(await api('/torbox/save', { method: 'POST', body: { id, fileIds: [...(pick || [])], title: r.name || r.title, stream, tmdbId, mediaType } })); } catch (e) { say('err', e.message); }
    setBusy(null);
  };
  const toggle = (f) => setPick((p) => { const n = new Set(p); n.has(f.id) ? n.delete(f.id) : n.add(f.id); return n; });

  // The audio and subtitle tracks of the main video file
  const [tracks, setTracks] = useState(null);
  useEffect(() => {
    const f = it?.ready && it.files.find((x) => x.video);
    if (!f || tracks) return;
    api(`/torbox/tracks/${id}/${f.id}`).then(setTracks).catch(() => setTracks({ audio: [], subs: [], read: false }));
  }, [it?.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  // Download button: save as soon as TorBox is ready (all the video files)
  const autoSaved = useRef(false);
  useEffect(() => {
    if (mode !== 'save' || autoSaved.current || !it?.ready || !pick || !canSave || job) return;
    autoSaved.current = true; save();
  }, [mode, it?.ready, pick, canSave]); // eslint-disable-line react-hooks/exhaustive-deps
  const files = it?.files || [], videos = files.filter((f) => f.video), many = videos.length > 1;
  const chosen = files.filter((f) => pick?.has(f.id)), chosenSize = chosen.reduce((a, f) => a + (f.size || 0), 0);
  return (
    <Sheet title={mode === 'play' ? 'Play from TorBox' : mode === 'save' ? 'Save from TorBox' : mode === 'device' ? 'Download from TorBox' : 'TorBox'} onClose={onClose} wide className={`tb-sheet tb-${mode}`}>
      <p className="tb-what" title={r.title}><Lightning size={16} weight="fill" />{r.title}</p>
      {err ? <div className="note">{err}</div> : !it ? (
        <p className="soft tb-wait"><span className="tb-dot" />{id == null ? 'Sending to TorBox' : 'Asking TorBox'}</p>
      ) : !it.ready ? (
        <div className="tb-fetch">
          <p><b>{cached ? 'Almost ready' : 'TorBox is fetching this one'}</b><span className="soft">{cached ? ' It was cached, so this takes seconds.' : ' It wasn’t cached, so it downloads in the cloud first. You can close this and come back.'}</span></p>
          <div className="tb-bar"><i style={{ width: `${Math.round((it.progress || 0) * 100)}%` }} /></div>
          <small className="soft">{Math.round((it.progress || 0) * 100)}%{it.speed ? `, ${fmtBytes(it.speed)}/s` : ''}{it.seeds != null ? `, ${it.seeds} seeds` : ''}</small>
        </div>
      ) : (
        <>
          {it.ready && (
            <div className="tb-tracks">
              {!tracks ? <span className="soft">Reading languages…</span> : !tracks.read && !tracks.subs.length ? <span className="soft">This file doesn&rsquo;t list its languages (common for MP4). VLC shows them when it plays.</span> : <>
                <span><SpeakerHigh size={15} weight="fill" />{tracks.audio.length ? tracks.audio.map((a, i) => <b key={i}>{langName(a.lang) || 'Unlabelled'}{a.ch ? ` ${a.ch > 2 ? `${a.ch - 1}.1` : a.ch === 2 ? 'stereo' : 'mono'}` : ''}{a.name ? <small> {a.name}</small> : null}</b>) : <b>Unlabelled</b>}</span>
                <span><ClosedCaptioning size={15} weight="fill" />{tracks.subs.length ? tracks.subs.map((x, i) => <b key={i}>{langName(x.lang) || x.name || 'Unlabelled'}{x.forced ? <small> forced</small> : x.file ? <small> file</small> : null}</b>) : <b>No subtitles</b>}</span>
              </>}
            </div>
          )}
          <ul className="tb-files">
            {(many ? videos : videos.slice(0, 1)).map((f) => (
              <li key={f.id}>
                {many && <input type="checkbox" checked={!!pick?.has(f.id)} onChange={() => toggle(f)} aria-label={`Save ${f.name}`} />}
                <div className="tb-name"><b title={f.name}>{f.name}</b><small className="soft">{fmtBytes(f.size)}</small></div>
                <span className="tb-do">
                  <button className={`btn lit ${mode === 'play' ? '' : 'small'}`} disabled={!!busy} onClick={() => vlc(f)}><Play size={mode === 'play' ? 18 : 15} weight="fill" />{mode === 'play' ? 'Play in VLC' : 'VLC'}</button>
                  {!phone && <button className="btn tile small" disabled={!!busy} onClick={() => open(f)} title="Open in the browser (plays MP4 / H.264 files)"><ArrowSquareOut size={15} />Browser</button>}
                  <button className={`btn ${mode === 'device' ? 'lit' : 'tile'} small`} disabled={!!busy} onClick={() => device(f)} title="Download to this device, straight from TorBox"><DownloadSimple size={15} weight="bold" />{mode === 'device' ? 'Download' : ''}</button>
                  <button className="btn tile small" onClick={() => copy(f)} aria-label="Copy the stream link"><Copy size={15} /></button>
                </span>
              </li>
            ))}
            {!videos.length && <li className="soft">No video files in this one.</li>}
          </ul>
          {!guest && <div className="tb-save">
            {job ? (
              <div className="tb-job">
                <b>{job.state === 'done' ? <><Check size={16} weight="bold" /> Saved to your library</> : job.state === 'failed' ? 'Saving stopped' : job.state === 'importing' ? 'Sorting into your library' : 'Saving to your PC'}</b>
                {job.state === 'failed' ? <small className="warn">{job.error}</small> : job.state !== 'done' && <><div className="tb-bar"><i style={{ width: `${job.total ? Math.round((job.got / job.total) * 100) : 0}%` }} /></div><small className="soft">{fmtBytes(job.got)} of {fmtBytes(job.total)}</small></>}
                {['saving', 'importing'].includes(job.state) && <small className="soft">It keeps going if you close this. <a href="#/downloads" onClick={onClose}>See it in Downloads</a></small>}
              </div>
            ) : (
              <>
                <small className="soft">{canSave ? `Downloads ${chosen.length > 1 ? `${chosen.length} files, ` : ''}${fmtBytes(chosenSize)} to your PC at full speed. No seeding.` : 'Saving needs one rebuild on the PC first (see Settings → TorBox).'}</small>
                <button className="btn lit" disabled={!canSave || !chosen.length || !!busy} onClick={save}><DownloadSimple size={17} weight="bold" />Save to library</button>
              </>
            )}
          </div>}
        </>
      )}
    </Sheet>
  );
}
